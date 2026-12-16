// Only the bounded offline runner provisions these examples and independent witness.
#[allow(unexpected_cfgs)]
mod supervised {
    #[cfg(c3_host)]
    mod process {
        use std::{fs, io::Write, path::PathBuf};
        use std::{
            fs::File,
            io::{BufRead, BufReader, Read},
            os::unix::{
                fs::{MetadataExt, PermissionsExt},
                net::UnixStream,
                process::CommandExt,
            },
            process::{Command, Stdio},
            thread,
            time::{Duration, Instant},
        };

        fn fresh() -> String {
            let mut b = [0; 16];
            File::open("/dev/urandom")
                .unwrap()
                .read_exact(&mut b)
                .unwrap();
            format!("{:032x}", u128::from_ne_bytes(b))
        }

        fn wait_for(mut ready: impl FnMut() -> bool) {
            let end = Instant::now() + Duration::from_secs(7);
            while !ready() {
                assert!(Instant::now() < end, "witness deadline");
                thread::sleep(Duration::from_millis(10));
            }
        }

        fn reply(stream: &mut BufReader<UnixStream>) -> Option<String> {
            let mut line = String::new();
            stream.take(512).read_line(&mut line).ok()?;
            line.strip_suffix('\n').map(str::to_owned)
        }

        struct Link {
            socket: BufReader<UnixStream>,
            nonce: String,
            seq: u32,
        }

        impl Link {
            fn call(&mut self, op: &str) -> Option<String> {
                self.seq += 1;
                let tag = format!("{} {} ", self.nonce, self.seq);
                writeln!(self.socket.get_mut(), "{tag}{op}").ok()?;
                reply(&mut self.socket)?
                    .strip_prefix(&tag)
                    .map(str::to_owned)
            }
        }

        fn exercise(case: &str) {
            let dir = PathBuf::from(std::env::var_os("C3_ROOT").unwrap()).join(case);
            fs::create_dir(&dir).unwrap();
            fs::create_dir(dir.join("empty")).unwrap();
            fs::create_dir(dir.join("evidence")).unwrap();
            let binding = format!(r#"{} ["a","b","c",1,1]"#, fresh());
            let exe = std::env::var_os("C3_HOST").unwrap();
            let mut child = Command::new(exe)
                .env_clear()
                .env("C3_CASE", case)
                .current_dir(&dir)
                .process_group(0)
                .stdin(Stdio::piped())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .unwrap();
            let mut bootstrap = child.stdin.take().unwrap();
            let pid = child.id();

            File::create_new(dir.join(format!("host.{pid}"))).unwrap();
            wait_for(|| dir.join("registered").exists());
            writeln!(bootstrap, "{}", binding).unwrap();
            drop(bootstrap);
            let path = dir.join("control.sock");
            wait_for(|| {
                path.metadata()
                    .is_ok_and(|m| m.permissions().mode() & 0o777 == 0o600)
            });
            wait_for(|| dir.join("socket_checked").exists());
            let socket = UnixStream::connect(&path).unwrap();
            socket
                .set_read_timeout(Some(Duration::from_secs(10)))
                .unwrap();
            socket
                .set_write_timeout(Some(Duration::from_secs(2)))
                .unwrap();
            let mut socket = BufReader::new(socket);
            let nonce = fresh();
            let hello = format!("{} {}", nonce, binding);
            writeln!(socket.get_mut(), "{hello}").unwrap();
            let ack = reply(&mut socket).unwrap();

            assert_eq!(ack, format!("bound {hello}"));
            let mut link = Link {
                socket,
                nonce,
                seq: 0,
            };
            let mut call = |op: &str| link.call(op).unwrap();
            assert_eq!(call("launch"), "ready");
            assert_eq!(call("second"), "Rejected");
            assert_eq!(call("first"), "Complete(3)");
            assert_eq!(call("first"), "Rejected");
            assert_eq!(call("second"), "Complete(5)");
            let pressure = case == "pressure";
            let cancel = case == "cancel_output";
            if pressure || cancel {
                assert_eq!(call("blocked"), "Open 2 0 false 0");
                assert_eq!(call("ack 2"), "held");
                assert_eq!(call("raw 3"), "held");
                assert_eq!(call("state"), "Open 2 0 false 0");
            }
            if pressure {
                assert_eq!(call("ack 1"), "trimmed 1");
                // Wait for a new blocked position, not the previous wake.
                assert_eq!(call("blocked"), "Open 3 1 false 0");
                assert_eq!(call("ack 2"), "trimmed 2");
            }
            let covered = if pressure { 2 } else { 0 };
            let last = if cancel { 2 } else { 4 };
            if cancel {
                assert_eq!(call("stop"), "Open 2 0 true 0");
                assert_eq!(call("cancel"), "waited 0");
                assert_eq!(call("cancel"), "held");
            } else {
                call("end");
                assert_eq!(call("first"), "Rejected");
                let end = if case == "truncated" {
                    "Incomplete"
                } else {
                    "Open"
                };
                assert_eq!(call("eof"), format!("{end} 4 {covered} false 0"));
                assert_eq!(call("finish"), "waited 0");
            }
            let expected = if cancel || case == "truncated" {
                "Incomplete"
            } else {
                "Clean"
            };
            let observed = call("state");
            let matches_evidence =
                |report: &str| report == format!("{expected} {last} {covered} {cancel} 6");
            assert!(matches_evidence(&observed));
            assert!(!matches_evidence(&format!(
                "{expected} {last} {last} {cancel} 6"
            )));
            if expected == "Incomplete" {
                assert!(!matches_evidence(&observed.replace("Incomplete", "Clean")));
            }
            assert_eq!(call("shutdown"), "held");
            for n in covered + 1..=last {
                let bytes = ["[ff, 00, 0d, 0a]", "[0a]", "[78, 0a]", "[78, 0a]"][n - 1];
                assert_eq!(call(&format!("raw {n}")), format!("{n} {bytes}"));
                assert_eq!(call(&format!("ack {n}")), format!("trimmed {n}"));
                assert_eq!(call(&format!("raw {n}")), "held");
            }
            let path = dir.join("host.lock");
            let lock = File::options().read(true).write(true).open(&path).unwrap();
            assert!(matches!(
                lock.try_lock(),
                Err(std::fs::TryLockError::WouldBlock)
            ));
            assert_eq!(call("shutdown"), "closed");
            drop(link);
            assert!(child.wait().unwrap().success());
            lock.try_lock().unwrap();
            assert_eq!(
                lock.metadata().unwrap().ino(),
                path.symlink_metadata().unwrap().ino()
            );
            assert!(!dir.join("control.sock").exists());
            drop(lock);
            fs::remove_file(path).unwrap();
            fs::remove_dir(dir.join("empty")).unwrap();
            File::create_new(dir.join("done")).unwrap();
            wait_for(|| dir.join("checked").exists());
        }

        #[test]
        fn wire() {
            exercise("wire")
        }
        #[test]
        fn truncated() {
            exercise("truncated")
        }
        #[test]
        fn pressure() {
            exercise("pressure")
        }
        #[test]
        fn cancel_output() {
            exercise("cancel_output")
        }
    }
}
