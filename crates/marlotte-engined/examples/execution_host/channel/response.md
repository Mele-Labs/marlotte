 the changes** in a small patch. Prefer *focused* checks.

1. Read the diff and verify the author.
2. Run `cargo test` locally.
3. Check the [guide](https://example.invalid/review) before adoption.

### Keep the original

- Preserve pending edits.
- Select a known revision.
- Compare the output.

```rust
fn collect_changes(items: &[Change]) -> Vec<String> {
    let mut changed = Vec::new();
    for item in items {
        if item.selected && !item.is_empty() {
            changed.push(format!("{}: {}", item.author, item.description));
        }
    }
    changed
}

#[test]
fn empty_input() {
    assert_eq!(collect_changes(&[]), Vec::<String>::new());
}
// Very long lines should stay in this block even on narrow displays and never expand the surrounding conversation or push the composer out of reach.
```

### Verify before adopting

Review the selection in the original view. Copy the exact source before editing.

<img src="https://example.invalid/no" onerror="alert(1)">
![preview](https://example.invalid/no)
[unsafe](javascript:alert(1))

An incomplete **phrase
