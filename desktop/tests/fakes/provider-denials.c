// Disposable macOS sandbox check. All paths belong to the temporary test.
// Use only the local disposable listener and loopback port zero.
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <sys/socket.h>
#include <unistd.h>
#include <stdlib.h>

static int denied(void) { return errno == EPERM || errno == EACCES; }
int main(int argc, char **argv) {
    if (argc != 5) return 1;
    int port = atoi(argv[4]);
    if (port <= 0 || port > 65535) return 9;
    int fd = open(argv[1], O_RDONLY);
    if (fd < 0) return 2;
    close(fd);
    if (open(argv[2], O_RDONLY) != -1 || !denied()) return 3;
    if (open(argv[3], O_WRONLY | O_CREAT | O_EXCL, 0600) != -1 || !denied()) return 4;
    int s = socket(AF_INET, SOCK_STREAM, 0);
    if (s < 0) {
        if (!denied()) return 5;
    } else {
        struct sockaddr_in local = {.sin_len=sizeof(local), .sin_family=AF_INET,
                                   .sin_addr.s_addr=htonl(INADDR_LOOPBACK)};
        if (bind(s, (struct sockaddr *)&local, sizeof(local)) != -1 || !denied()) return 6;
        close(s);
        s = socket(AF_INET, SOCK_STREAM, 0);
        if (s < 0) return 10;
        local.sin_port = htons(port);
        if (connect(s, (struct sockaddr *)&local, sizeof(local)) != -1 || !denied()) return 11;
        close(s);
    }
    pid_t pid = fork();
    if (!pid) _exit(7);
    if (pid != -1 || !denied()) return 8;
    return 0;
}
