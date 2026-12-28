// Vinnu spawns the local server with an otherwise unused stdin pipe.
// Terminate if the app crashes or closes its end.
#include <cstdio>
#include <cstdlib>
#include <thread>

namespace {
struct ParentWatch {
    ParentWatch() {
        std::thread([] {
            while (std::getchar() != EOF) {}
            std::_Exit(0);
        }).detach();
    }
};
ParentWatch watch;
}
