typedef int (*Mixer)(int, int);

static int saturate(int n) { return n < -32768 ? -32768 : n > 32767 ? 32767 : n; }
static int sum(int left, int right) { return saturate(left + right); }
static int mid(int left, int right) { return (left + right) / 2; }
static int side(int left, int right) { return (left - right) / 2; }
static int multiply(int left, int right) { return saturate(left * right / 32768); }

static Mixer const volatile modes[] = {sum, mid, side, multiply};

int mix(unsigned mode, short left, short right) {
    return modes[mode & 3](left, right);
}
