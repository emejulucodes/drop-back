//! The only place where US cents become token stroops.

/// 1 USDC = 10,000,000 stroops, so 1 cent = 100,000 stroops.
pub const STROOPS_PER_CENT: i128 = 100_000;

/// Converts US cents to stroops. Exact for every `u64`.
// `u64::MAX * 100_000` is about 1.8e24 and `i128::MAX` is about 1.7e38, so this
// multiplication cannot overflow. The test below covers the largest input.
#[allow(clippy::arithmetic_side_effects)]
pub const fn cents_to_stroops(cents: u64) -> i128 {
    cents as i128 * STROOPS_PER_CENT
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_known_amounts_exactly() {
        assert_eq!(cents_to_stroops(0), 0);
        assert_eq!(cents_to_stroops(1), 100_000);
        assert_eq!(cents_to_stroops(100), 10_000_000);
        assert_eq!(cents_to_stroops(2_500), 250_000_000);
    }

    #[test]
    fn largest_input_is_exact() {
        assert_eq!(
            cents_to_stroops(u64::MAX),
            1_844_674_407_370_955_161_500_000
        );
    }
}
