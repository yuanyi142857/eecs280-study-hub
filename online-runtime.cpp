// Website version only: linked into every program that online.js compiles. AddressSanitizer does not
// exist in the browser, so this finds leaks, double deletes, bad deletes and new/delete[] mix-ups.
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <new>
namespace {
struct Slot { void *p; unsigned sz; unsigned char kind; unsigned char state; }; // state 0 empty,1 live,2 freed
const unsigned N = 1u << 16;
Slot tab[N];
unsigned long live_n = 0, live_bytes = 0, total_allocs = 0;
bool off = false;
unsigned h(void *p) { unsigned long x = (unsigned long)p; x ^= x >> 7; x *= 2654435761u; return (unsigned)(x & (N - 1)); }
Slot *find(void *p) { for (unsigned i = h(p), k = 0; k < N; ++k, i = (i + 1) & (N - 1)) { if (tab[i].state == 0) return nullptr; if (tab[i].p == p) return &tab[i]; } return nullptr; }
Slot *put(void *p) { for (unsigned i = h(p), k = 0; k < N; ++k, i = (i + 1) & (N - 1)) { if (tab[i].state == 0 || tab[i].p == p) return &tab[i]; } return nullptr; }
const char *nm(int k) { return k ? "new[]" : "new"; }
void *alloc(std::size_t n, int kind) {
  void *p = std::malloc(n ? n : 1);
  if (!p) { std::fprintf(stderr, "e280: out of memory\n"); std::abort(); }
  std::memset(p, 0xCD, n);  // uninitialized memory looks like garbage, as it can on a real machine
  if (!off) { Slot *s = put(p); if (s) { s->p = p; s->sz = n; s->kind = kind; s->state = 1; ++live_n; live_bytes += n; ++total_allocs; } }
  return p;
}
void dealloc(void *p, int kind) {
  if (!p) return;
  if (off) return;
  Slot *s = find(p);
  if (!s) { std::fprintf(stderr, "\nE280_MEM: delete of a pointer that did not come from new (stack, static, or the middle of a block). Undefined behavior.\n"); std::abort(); }
  if (s->state == 2) { std::fprintf(stderr, "\nE280_MEM: DOUBLE DELETE of a %u-byte block. Undefined behavior.\n", s->sz); std::abort(); }
  if (s->kind != kind) { std::fprintf(stderr, "\nE280_MEM: memory from %s released with %s. Use %s.\n", nm(s->kind), kind ? "delete[]" : "delete", s->kind ? "delete[]" : "delete"); std::abort(); }
  s->state = 2; --live_n; live_bytes -= s->sz;
  std::memset(p, 0xDD, s->sz);  // freed memory is scribbled and never reused: use-after-free reads 0xDDDDDDDD
}
struct Reporter { ~Reporter() {
  off = true;
  if (live_n) std::fprintf(stderr, "\nE280_LEAK: %lu block(s), %lu bytes allocated with new were never deleted.\n", live_n, live_bytes);
  std::fprintf(stderr, "\nE280_HEAP: %lu allocation(s) total.\n", total_allocs);
} } reporter;
}
void *operator new(std::size_t n) { return alloc(n, 0); }
void *operator new[](std::size_t n) { return alloc(n, 1); }
void operator delete(void *p) noexcept { dealloc(p, 0); }
void operator delete[](void *p) noexcept { dealloc(p, 1); }
void operator delete(void *p, std::size_t) noexcept { dealloc(p, 0); }
void operator delete[](void *p, std::size_t) noexcept { dealloc(p, 1); }
void *operator new(std::size_t n, const std::nothrow_t &) noexcept { return alloc(n, 0); }
void *operator new[](std::size_t n, const std::nothrow_t &) noexcept { return alloc(n, 1); }
