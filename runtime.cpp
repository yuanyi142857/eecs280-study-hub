// Linked into every program the study hub runs.
//
// AddressSanitizer finds bad reads, writes and deletes, but on a Mac it can't
// find leaks, so this keeps a list of blocks from new that are still alive. It
// also catches new/delete[] mix-ups and runaway allocation, and makes sure
// output isn't lost when a program crashes or runs out of time.
#include <csignal>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <new>

extern "C" void __sanitizer_set_death_callback(void (*callback)());
extern "C" void __sanitizer_print_stack_trace();
extern "C" void __sanitizer_symbolize_pc(void *pc, const char *format, char *out, std::size_t size);

namespace {

struct Block { void *p; std::size_t size; bool array; void *caller; Block *next; };

const std::size_t BUCKETS = 1u << 17;
const std::size_t MAX_BYTES = 512u * 1024 * 1024;
Block *table[BUCKETS];
unsigned long live_blocks = 0, live_bytes = 0, total_blocks = 0;
bool finished = false;

Block **bucket(void *p) {
  unsigned long x = reinterpret_cast<unsigned long>(p) >> 4;
  return &table[(x ^ (x >> 17)) & (BUCKETS - 1)];
}

[[noreturn]] void stop(const char *kind, const char *message) {
  std::fflush(stdout);
  std::fprintf(stderr, "\n%s: %s\n", kind, message);
  std::fprintf(stderr, "\nE280_TRACE\n");
  __sanitizer_print_stack_trace();
  std::fflush(stderr);
  std::_Exit(99);
}

void *allocate(std::size_t size, bool array, void *caller) {
  if (size > MAX_BYTES || live_bytes + size > MAX_BYTES)
    stop("E280_LIMIT", "Your program asked for more than 512 MB of memory.");
  void *p = std::malloc(size ? size : 1);
  Block *b = static_cast<Block *>(std::malloc(sizeof(Block)));
  if (!p || !b) stop("E280_LIMIT", "Out of memory.");
  std::memset(p, 0xCD, size);  // uninitialized memory looks like garbage
  Block **head = bucket(p);
  *b = Block{p, size, array, caller, *head};
  *head = b;
  ++live_blocks; ++total_blocks; live_bytes += size;
  return p;
}

void release(void *p, bool array) {
  if (!p) return;
  for (Block **at = bucket(p); *at; at = &(*at)->next) {
    Block *b = *at;
    if (b->p != p) continue;
    if (b->array != array && !finished)
      stop("E280_MEM", b->array ? "Memory from new[] was released with delete. Use delete[]."
                                : "Memory from new was released with delete[]. Use delete.");
    *at = b->next;
    --live_blocks; live_bytes -= b->size;
    std::free(b);
    break;
  }
  std::free(p);  // for a pointer that isn't in the table, AddressSanitizer explains what's wrong
}

void flush_output() { std::fflush(stdout); }

void on_signal(int sig) {
  std::fflush(stdout);
  if (sig == SIGABRT) {  // cpp.py reads the line number from this
    std::fprintf(stderr, "\nE280_TRACE\n");
    __sanitizer_print_stack_trace();
  }
  std::signal(sig, SIG_DFL);
  std::raise(sig);
}

// Prints one E280_FROM line per place in the student's code that made a leaked block.
void print_leak_sources() {
  void *seen[32];
  int count = 0;
  for (Block *b : table)
    for (; b && count < 32; b = b->next) {
      bool is_new = true;
      for (int i = 0; i < count; ++i) is_new = is_new && seen[i] != b->caller;
      if (!is_new) continue;
      seen[count++] = b->caller;
      char place[256] = "";
      __sanitizer_symbolize_pc(static_cast<char *>(b->caller) - 1, "%s:%l", place, sizeof place);
      std::fprintf(stderr, "\nE280_FROM: %s\n", place);
    }
}

struct Runtime {
  Runtime() {
    std::setvbuf(stdout, nullptr, _IOLBF, 1 << 16);
    __sanitizer_set_death_callback(flush_output);
    std::signal(SIGABRT, on_signal);
    std::signal(SIGTERM, on_signal);
  }
  ~Runtime() {  // linked first, so this runs after every other global is destroyed
    finished = true;
    std::fflush(stdout);
    if (live_blocks) {
      std::fprintf(stderr, "\nE280_LEAK: %lu block%s (%lu bytes) from new %s never deleted.\n", live_blocks,
                   live_blocks == 1 ? "" : "s", live_bytes, live_blocks == 1 ? "was" : "were");
      print_leak_sources();
    }
    std::fprintf(stderr, "\nE280_HEAP: %lu allocation%s in total.\n", total_blocks, total_blocks == 1 ? "" : "s");
  }
} runtime;

}  // namespace

void *operator new(std::size_t n) { return allocate(n, false, __builtin_return_address(0)); }
void *operator new[](std::size_t n) { return allocate(n, true, __builtin_return_address(0)); }
void *operator new(std::size_t n, const std::nothrow_t &) noexcept { return allocate(n, false, __builtin_return_address(0)); }
void *operator new[](std::size_t n, const std::nothrow_t &) noexcept { return allocate(n, true, __builtin_return_address(0)); }
void operator delete(void *p) noexcept { release(p, false); }
void operator delete[](void *p) noexcept { release(p, true); }
void operator delete(void *p, std::size_t) noexcept { release(p, false); }
void operator delete[](void *p, std::size_t) noexcept { release(p, true); }
