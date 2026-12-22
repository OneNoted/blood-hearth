#include <stdint.h>

__attribute__((import_module("device"), import_name("adc")))
extern int read_block(uint32_t channel, uint16_t *samples, uint32_t capacity);
__attribute__((import_module("device"), import_name("micros")))
extern uint64_t micros(void);
__attribute__((import_module("device"), import_name("publish")))
extern void publish(const void *packet, uint32_t size);

struct packet {
    uint64_t time;
    uint16_t channel;
    uint16_t peak;
    uint16_t mean;
    uint16_t count;
};

static uint16_t samples[32];
static struct packet report;
static uint32_t armed = 15;

int scan(uint32_t channel) {
    if (channel >= 4) return -1;
    int count = read_block(channel, samples, 32);
    if (count < 1 || count > 32) return -2;

    uint32_t sum = 0;
    uint16_t peak = 0;
    for (int i = 0; i < count; ++i) {
        uint16_t v = samples[i] & 4095;
        sum += v;
        if (v > peak) peak = v;
    }
    uint32_t bit = 1u << channel;
    if (peak <= 2200) armed |= bit;
    if (peak < 3000 || !(armed & bit)) return 0;
    armed &= ~bit;

    report.time = micros();
    report.channel = channel;
    report.peak = peak;
    report.mean = (sum + count / 2) / count;
    report.count = count;
    publish(&report, sizeof report);
    return peak;
}
