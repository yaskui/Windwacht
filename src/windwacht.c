// Standalone UDP transport, built separately from the game's runtime.
#include "coop_net.h"
#include "coop_upnp.h"
#include "coop_steam.h"
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <signal.h>
#include <math.h>
#ifdef _WIN32
#include <windows.h>
uint64_t plat_now_ns(void) { return GetTickCount64() * 1000000ull; }
static void wait_tick(void) { Sleep(20); }
#else
#include <time.h>
uint64_t plat_now_ns(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1000000000ull + t.tv_nsec;
}
static void wait_tick(void) { nanosleep(&(struct timespec){0, 20000000}, NULL); }
#endif
uint64_t rt_log_bytes;
void rt_log_capped(void) {}

// Neither router configuration nor the Steam client is part of a dedicated server.
void coop_upnp_start(int port) {}
void coop_upnp_stop(void) {}
void coop_upnp_shutdown(void) {}
void coop_upnp_status(CoopUpnpStatus *out) { memset(out, 0, sizeof *out); }
int coop_steam_env(void) { return 0; }
bool coop_steam_init(char *err, size_t cap) { return false; }
bool coop_steam_parse_peer(const char *s, uint64_t *id) { return false; }
uint32_t coop_steam_addr_of(uint64_t id) { return 0; }
void coop_steam_session_begin(void) {}
void coop_steam_session_end(void) {}
void coop_steam_set_hosting(bool on) {}
int coop_steam_send(uint32_t ip, const void *buf, int len) { return -1; }
int coop_steam_recv(unsigned char *buf, int cap, uint32_t *from) { return -1; }
void coop_steam_poll(void) {}

static volatile sig_atomic_t done;
int windwacht_host_poses(void);
static void finish(int sig) { done = 1; }

// Protocol 129, runtime/coop/world.inc. Only monotonic unlocks are replayable.
typedef struct { float pos[3]; uint32_t hashid; char flag[96]; uint32_t area; } WorldFlag;
_Static_assert(sizeof(WorldFlag) == COOP_EVENT_DATA, "world event ABI");
enum { UNLOCKS = 287 };
static char names[UNLOCKS][40];
static char unlocked[UNLOCKS + 1];
static int cursor[COOP_MAX_PLAYERS];
static uint64_t joined[COOP_MAX_PLAYERS];
static double hour = -1;

static void restore_state(void) {
    const char *bits = getenv("WIND_UNLOCKS"), *clock = getenv("WIND_HOUR");
    if (clock) {
        double h = atof(clock);
        if (isfinite(h) && h >= 0 && h < 24) hour = h;
    }
    memset(unlocked, '0', UNLOCKS);
    if (bits && strlen(bits) == UNLOCKS && strspn(bits, "01") == UNLOCKS)
        memcpy(unlocked, bits, UNLOCKS);
    for (int i = 0; i < 136; i++) {
        snprintf(names[i], 40, "Clear_Dungeon%03d", i);
        snprintf(names[136+i], 40, "CompleteTreasure_Dungeon%03d", i);
    }
    for (int i = 0; i < 15; i++) snprintf(names[272+i], 40, "MapTower_%02d", i+1);
}

static void record_flag(const unsigned char *data, int len) {
    WorldFlag w;
    if (len != sizeof w) return;
    memcpy(&w, data, sizeof w);
    if (w.hashid || !memchr(w.flag, 0, sizeof w.flag)) return;
    for (int i = 0; i < UNLOCKS; i++) {
        if (strcmp(w.flag, names[i])) continue;
        if (unlocked[i] != '1') {
            unlocked[i] = '1';
            printf("UNLOCK %d\n", i);
            fflush(stdout);
        }
        break;
    }
}

static int tick_world(uint64_t now) {
    static uint64_t previous;
    int active = 0;
    for (int id = 1; id < COOP_MAX_PLAYERS; id++) {
        CoopState s;
        double age;
        coop_net_view(id);
        bool ready = coop_net_get_remote(&s, &age) && age < 2 && (s.flags & COOP_FLAG_IN_WORLD);
        coop_net_view(-1);
        if (!ready) { joined[id] = 0; continue; }
        active++;
        if (!joined[id]) { joined[id] = now; cursor[id] = 0; }
        if (now - joined[id] < 1500000000ull) continue;
        int budget = 2;
        while (cursor[id] < UNLOCKS && budget) {
            int i = cursor[id];
            if (unlocked[i] == '1') {
                WorldFlag w = {.area = s.area};
                memcpy(w.pos, s.pos, sizeof w.pos);
                snprintf(w.flag, sizeof w.flag, "%s", names[i]);
                if (!coop_net_send_event_to(id, 1, &w, sizeof w)) break;
                budget--;
            }
            cursor[id]++;
        }
    }
    if (active && hour < 0) {
        float h; double age;
        if (coop_net_remote_hour(&h, &age) && age < 2) hour = fmod(h, 24.0);
    }
    if (active && previous && hour >= 0) hour = fmod(hour + (now - previous) / 60000000000.0, 24.0);
    previous = active ? now : 0;
    coop_net_set_hour(active ? (float)hour : -1);
    return active;
}

int main(int argc, char **argv) {
    CoopNetConfig cfg;
    if (!coop_net_env_config(&cfg) || !cfg.code[0] || cfg.steam) return 2;
    bool probe = argc == 2 && !strcmp(argv[1], "--probe");
    bool monitor = argc == 2 && !strcmp(argv[1], "--monitor");
    if (cfg.mode != ((probe || monitor) ? COOP_MODE_JOIN : COOP_MODE_HOST)) return 2;
    signal(SIGINT, finish);
    signal(SIGTERM, finish);
    if (!coop_net_start(&cfg)) {
        fprintf(stderr, "UDP: %s\n", coop_net_error());
        return 1;
    }
    if (!probe && !monitor) {
        restore_state();
        coop_net_set_share_prog(true);
        coop_net_set_share_inv(true);
        coop_net_set_share_rupees(true);
        coop_net_set_share_upgrades(true);
        coop_net_set_shared_story(true);
        // No local avatar or save UI. Clients must be able to save independently.
        coop_net_set_hostsave(false);
    } else if (probe) {
        CoopState s = {.flags = COOP_FLAG_IN_WORLD, .pos = {10, 120, 10}};
        coop_net_set_local(&s);
        if (getenv("WIND_TEST")) coop_net_set_hour(8.0f);
    }
    puts("READY");
    fflush(stdout);
    uint64_t next = 0;
    while (!done) {
        uint16_t type;
        unsigned char data[COOP_EVENT_DATA];
        int len;
        // The network thread has already forwarded shared events to the other links.
        while (coop_net_next_event(&type, data, &len)) {
            if (type == 1 && !probe && !monitor) record_flag(data, len);
            if (probe && type == 1 && len == sizeof(WorldFlag)) {
                WorldFlag w;
                memcpy(&w, data, sizeof w);
                if (!strncmp(w.flag, "MapTower_01", sizeof w.flag)) puts("TEST_UNLOCK");
            }
        }
        uint64_t now = plat_now_ns();
        int active = probe || monitor ? 0 : tick_world(now);
        if (now >= next) {
            uint32_t tx, rx;
            bool known;
            coop_net_stats(&tx, &rx, &known);
            printf("STATE %d %u %u %u\n", coop_net_my_id(), coop_net_players(2.0), tx, rx);
            if (probe && getenv("WIND_TEST")) {
                static bool sent;
                WorldFlag w = {.flag = "MapTower_01"};
                if (!sent && !strcmp(cfg.name, "A")) sent = coop_net_send_event(1, &w, sizeof w);
                float h; double age;
                if (coop_net_remote_hour(&h, &age) && age < 1) printf("TEST_TIME %.6f\n", h);
            }
            if (!probe && !monitor) printf("CLOCK %.7f %d\n", hour, active);
            if (monitor) {
                CoopState st = {0};
                uint64_t session;
                double age, clock_age;
                float hour = -1;
                bool live = coop_net_get_host(&st, &age, &session) && age < 2;
                if (!coop_net_remote_hour(&hour, &clock_age) || clock_age > 3) hour = -1;
                CoopObject objects[COOP_OBJ_MAX];
                int n = coop_net_remote_objects(objects, COOP_OBJ_MAX, 1.5);
                printf("WORLD %d %.4f %d %d\n", live && (st.flags & COOP_FLAG_IN_WORLD),
                       hour, windwacht_host_poses(), n);
            }
            fflush(stdout);
            next = now + 500000000ull;
        }
        wait_tick();
    }
    coop_net_stop();
    return 0;
}
