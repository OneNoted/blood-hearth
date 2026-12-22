typedef unsigned int u32;
typedef unsigned char u8;
typedef signed short i16;

static const i16 corrections[] = {-80, 20, 7, -11, 0, 4};
static volatile u8 samples[64];

int measure(u32 index, u32 count, u32 phase) {
    if (count == 0 || count > 64 || index >= 6) return -1;
    for (u32 i = 0; i < count; ++i) {
        samples[i] = (u8)(phase + i * 19);
    }
    int total = 0;
    for (u32 i = 0; i < count; ++i) {
        int value = samples[i] + corrections[index];
        total += value > 0 ? value : 0;
    }
    return total / (int)count;
}
