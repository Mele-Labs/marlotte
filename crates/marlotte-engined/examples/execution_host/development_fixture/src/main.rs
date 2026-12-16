fn greeting() -> &'static str {
    "Hello"
}

fn main() {
    println!("<main><h1>{}</h1></main>", greeting());
}

#[test]
fn unit() {
    assert!(!greeting().trim().is_empty());
}

#[test]
fn regression() {
    assert!(greeting().starts_with("Hello"));
}
