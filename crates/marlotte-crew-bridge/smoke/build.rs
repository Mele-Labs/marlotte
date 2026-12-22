fn main() {
    // Node supplies its own symbols when it loads the addon.
    println!("cargo:rustc-link-arg-cdylib=-undefined");
    println!("cargo:rustc-link-arg-cdylib=dynamic_lookup");
}
