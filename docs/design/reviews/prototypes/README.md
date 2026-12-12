# Prototype review records

Independent reviews of the two throwaway browser prototypes that the Ship and Voyage directions rest on. They are evidence: not UX review records under [../README.md](../README.md), not rows in [../findings.md](../findings.md), and not design authority. What the owner accepted from them is in [ship-experience.md](../../ship-experience.md), [craftsmanship/ADDENDUM.md](../../craftsmanship/ADDENDUM.md) and ledger version 22 ([design-ledger.md](../../design-ledger.md#owner-rulings-version-22)).

| Prototype | Rounds | Final verdict | Here | Archive sha256 |
|---|---|---|---|---|
| Voyage craftsmanship pass | 4 | Approve with minors: no Blocking or open Major findings | [voyage/](voyage/review.md) | `e553d26e93ce36e8a0fca6dc01aa1247ea349cdaed80bdfe00d62f53dc157db7` |
| Ship experience study | 6 | Approve: no Blocking or Major findings | [ship-study/](ship-study/review.md) | `89eab48db77fd9ac4a9f55feae12a580c71e2af75010c8ea8e3363d2289ff7f5` |

Each file names its source hash and import in its header. The Ship study also keeps its report, the study and the dispositions of its findings.

What these records do not show:

- Native acceptance. Both are browser prototypes with no Engine behind them: the Voyage prototype plays a scripted scenario, and everything in the Ship study is simulated. Browser evidence is never native acceptance ([craftsmanship/ACCEPTANCE.md](../../craftsmanship/ACCEPTANCE.md)).
- Other engines. The Ship reviewer ran Chromium only.
- Screen reader behaviour and text scaling. Unverified.

Renders, screenshots, validation logs, scripts, `node_modules` and build output stay in the archives, which are held outside the repository ([source-register.md](../../source-register.md#prototype-review-archives)). Links to them from these records do not resolve here.
