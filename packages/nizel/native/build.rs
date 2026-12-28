fn main() {
    if std::env::var_os("CARGO_FEATURE_EXPERIMENTAL_BLOOD").is_some() {
        println!("cargo:rerun-if-env-changed=NIZEL_BLOOD_DIR");
        let dir = std::path::PathBuf::from(
            std::env::var_os("NIZEL_BLOOD_DIR")
                .expect("Set NIZEL_BLOOD_DIR to the directory produced by build.sh --static-only"),
        );
        let lib = dir.join("libnizel_blood.a");
        assert!(lib.is_file(), "Missing {}", lib.display());
        println!("cargo:rerun-if-changed={}", lib.display());
        println!(
            "cargo:rustc-link-search=native={}",
            dir.canonicalize().unwrap().display()
        );
        println!("cargo:rustc-link-lib=static=nizel_blood");
    }
}
