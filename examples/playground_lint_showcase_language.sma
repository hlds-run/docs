#pragma semicolon 1

// Keep this file self-contained: these checks cannot prove how an include
// would affect the names and tags in the source.
enum Badge:BadgeCount { FirstBadge };

// TODO: Track unfinished work in an issue before publishing.
static stock unused_helper() { return 7; } // No references to this private stock.

score() { return 1; }
stock adjust(score) { return score; } // The parameter hides the score function.

public lint_demo_branch(flag) {
    if (flag) {
        return 2;
    } else {
        exit 3;
    }
    return 4; // Both branches end control flow.
}

public lint_demo_tags() {
    new Badge:tagged = Badge:1;
    return score() + adjust(_:Badge:Badge:tagged); // The second Badge cast is redundant.
}

// Score 5 with classic scoring; the demo lowers its limit to 3.
public lint_demo_complexity(rank, premium, active) {
    new points = rank > 3 ? 2 : 1;
    if (premium && active) {
        points++;
    }
    if (rank > 10) {
        points++;
    }
    return points;
}
