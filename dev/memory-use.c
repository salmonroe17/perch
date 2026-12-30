// How much memory processes use, counted as Activity Monitor does, which Electron
// can't: it counts what processes share once for each of them.
// Reads lines of process ids and answers each with their total in bytes. It ends
// with Perch, when its input closes.
#include <libproc.h>
#include <stdio.h>
#include <stdlib.h>

int main(void) {
  char line[8192];
  setvbuf(stdout, NULL, _IOLBF, 0);
  while (fgets(line, sizeof line, stdin)) {
    unsigned long long total = 0;
    char *at = line, *end;
    for (long pid; pid = strtol(at, &end, 10), end != at; at = end) {
      struct rusage_info_v2 info;
      if (proc_pid_rusage((int)pid, RUSAGE_INFO_V2, (rusage_info_t *)&info) == 0) total += info.ri_phys_footprint;
    }
    printf("%llu\n", total);
  }
}
