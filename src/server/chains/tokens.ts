/**
 * Tokens principales por red (contratos verificados en cadena: symbol() y decimals()
 * consultados en vivo el 2026-12-02) con su id de CoinGecko para valorarlos.
 */

export interface CuratedToken {
  contract: string;
  symbol: string;
  name: string;
  decimals: number;
  coingeckoId: string;
}

const t = (contract: string, symbol: string, name: string, decimals: number, coingeckoId: string): CuratedToken => ({
  contract,
  symbol,
  name,
  decimals,
  coingeckoId,
});

export const EVM_TOKENS: Record<string, CuratedToken[]> = {
  ethereum: [
    t("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", "USDC", "USD Coin", 6, "usd-coin"),
    t("0xdAC17F958D2ee523a2206206994597C13D831ec7", "USDT", "Tether USD", 6, "tether"),
    t("0x6B175474E89094C44Da98b954EedeAC495271d0F", "DAI", "Dai", 18, "dai"),
    t("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", "WETH", "Wrapped Ether", 18, "weth"),
    t("0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", "WBTC", "Wrapped Bitcoin", 8, "wrapped-bitcoin"),
    t("0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", "cbBTC", "Coinbase Wrapped BTC", 8, "coinbase-wrapped-btc"),
    t("0x514910771AF9Ca656af840dff83E8264EcF986CA", "LINK", "Chainlink", 18, "chainlink"),
    t("0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", "UNI", "Uniswap", 18, "uniswap"),
    t("0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", "stETH", "Lido Staked Ether", 18, "staked-ether"),
    t("0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0", "wstETH", "Wrapped stETH", 18, "wrapped-steth"),
    t("0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", "AAVE", "Aave", 18, "aave"),
    t("0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32", "LDO", "Lido DAO", 18, "lido-dao"),
    t("0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", "SHIB", "Shiba Inu", 18, "shiba-inu"),
    t("0x6982508145454Ce325dDbE47a25d4ec3d2311933", "PEPE", "Pepe", 18, "pepe"),
    t("0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c", "EURC", "Euro Coin", 6, "euro-coin"),
  ],
  arbitrum: [
    t("0xaf88d065e77c8cC2239327C5EDb3A432268e5831", "USDC", "USD Coin", 6, "usd-coin"),
    t("0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8", "USDC.e", "USD Coin (puente)", 6, "usd-coin"),
    t("0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", "USDT", "Tether USD", 6, "tether"),
    t("0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", "DAI", "Dai", 18, "dai"),
    t("0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", "WETH", "Wrapped Ether", 18, "weth"),
    t("0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f", "WBTC", "Wrapped Bitcoin", 8, "wrapped-bitcoin"),
    t("0x912CE59144191C1204E64559FE8253a0e49E6548", "ARB", "Arbitrum", 18, "arbitrum"),
    t("0xf97f4df75117a78c1A5a0DBb814Af92458539FB4", "LINK", "Chainlink", 18, "chainlink"),
    t("0xfc5A1A6EB076a2C7aD06eD22C90d7E710E35ad0a", "GMX", "GMX", 18, "gmx"),
  ],
  optimism: [
    t("0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", "USDC", "USD Coin", 6, "usd-coin"),
    t("0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", "USDT", "Tether USD", 6, "tether"),
    t("0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", "DAI", "Dai", 18, "dai"),
    t("0x4200000000000000000000000000000000000006", "WETH", "Wrapped Ether", 18, "weth"),
    t("0x4200000000000000000000000000000000000042", "OP", "Optimism", 18, "optimism"),
    t("0x68f180fcCe6836688e9084f035309E29Bf0A2095", "WBTC", "Wrapped Bitcoin", 8, "wrapped-bitcoin"),
    t("0x350a791Bfc2C21F9Ed5d10980Dad2e2638ffa7f6", "LINK", "Chainlink", 18, "chainlink"),
  ],
  base: [
    t("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", "USDC", "USD Coin", 6, "usd-coin"),
    t("0x4200000000000000000000000000000000000006", "WETH", "Wrapped Ether", 18, "weth"),
    t("0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", "cbBTC", "Coinbase Wrapped BTC", 8, "coinbase-wrapped-btc"),
    t("0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb", "DAI", "Dai", 18, "dai"),
    t("0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA", "USDbC", "USD Base Coin", 6, "usd-coin"),
    t("0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22", "cbETH", "Coinbase Wrapped Staked ETH", 18, "coinbase-wrapped-staked-eth"),
    t("0x940181a94A35A4569E4529A3CDfB74e38FD98631", "AERO", "Aerodrome", 18, "aerodrome-finance"),
    t("0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42", "EURC", "Euro Coin", 6, "euro-coin"),
  ],
  polygon: [
    t("0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", "USDC", "USD Coin", 6, "usd-coin"),
    t("0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174", "USDC.e", "USD Coin (puente)", 6, "usd-coin"),
    t("0xc2132D05D31c914a87C6611C10748AEb04B58e8F", "USDT", "Tether USD", 6, "tether"),
    t("0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063", "DAI", "Dai", 18, "dai"),
    t("0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", "WETH", "Wrapped Ether", 18, "weth"),
    t("0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6", "WBTC", "Wrapped Bitcoin", 8, "wrapped-bitcoin"),
    t("0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", "WPOL", "Wrapped POL", 18, "polygon-ecosystem-token"),
    t("0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39", "LINK", "Chainlink", 18, "chainlink"),
    t("0xD6DF932A45C0f255f85145f286eA0b292B21C90B", "AAVE", "Aave", 18, "aave"),
  ],
  bsc: [
    t("0x55d398326f99059fF775485246999027B3197955", "USDT", "Tether USD", 18, "tether"),
    t("0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", "USDC", "USD Coin", 18, "usd-coin"),
    t("0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409", "FDUSD", "First Digital USD", 18, "first-digital-usd"),
    t("0x2170Ed0880ac9A755fd29B2688956BD959F933F8", "ETH", "Ether (BNB Chain)", 18, "ethereum"),
    t("0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c", "BTCB", "Bitcoin (BNB Chain)", 18, "binance-bitcoin"),
    t("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", "WBNB", "Wrapped BNB", 18, "wbnb"),
    t("0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82", "CAKE", "PancakeSwap", 18, "pancakeswap-token"),
    t("0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3", "DAI", "Dai", 18, "dai"),
    t("0x1D2F0da169ceB9fC7B3144628dB156f3F6c60dBE", "XRP", "XRP (BNB Chain)", 18, "ripple"),
  ],
};

/** Mints SPL principales de Solana. */
export const SOLANA_TOKENS: CuratedToken[] = [
  t("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC", "USD Coin", 6, "usd-coin"),
  t("Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT", "Tether USD", 6, "tether"),
  t("So11111111111111111111111111111111111111112", "wSOL", "Wrapped SOL", 9, "solana"),
  t("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "JUP", "Jupiter", 6, "jupiter-exchange-solana"),
  t("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "BONK", "Bonk", 5, "bonk"),
  t("mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", "mSOL", "Marinade Staked SOL", 9, "msol"),
  t("J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", "jitoSOL", "Jito Staked SOL", 9, "jito-staked-sol"),
  t("bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", "bSOL", "BlazeStake Staked SOL", 9, "blazestake-staked-sol"),
  t("jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", "JTO", "Jito", 9, "jito-governance-token"),
  t("EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", "WIF", "dogwifhat", 6, "dogwifcoin"),
  t("HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", "PYTH", "Pyth Network", 6, "pyth-network"),
  t("4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", "RAY", "Raydium", 6, "raydium"),
  t("7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", "POPCAT", "Popcat", 9, "popcat"),
  t("6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", "TRUMP", "Official Trump", 6, "official-trump"),
  t("HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr", "EURC", "Euro Coin", 6, "euro-coin"),
  t("2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", "PYUSD", "PayPal USD", 6, "paypal-usd"),
];

/** Tokens TRC-20 principales de Tron. */
export const TRON_TOKENS: CuratedToken[] = [
  t("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", "USDT", "Tether USD", 6, "tether"),
  t("TEkxiTehnzSmSe2XqrBj4w32RUN966rdz8", "USDC", "USD Coin", 6, "usd-coin"),
  t("TPYmHEhy5n8TCEfYGqW2rPxsghSfzghPDn", "USDD", "USDD", 18, "usdd"),
  t("TNUC9Qb1rRpS5CbWLmNMxXBjyFoydXjWFR", "WTRX", "Wrapped TRX", 6, "wrapped-tron"),
  t("TAFjULxiVgT4qWk6UZwjqwZXTSaGaqnVp4", "BTT", "BitTorrent", 18, "bittorrent"),
  t("TCFLL5dx5ZJdKnWuesXxi1VPwjLVmWZZy9", "JST", "JUST", 18, "just"),
  t("TSSMHYeV2uE9qYH95DqyoCuNCzEL1NvU3S", "SUN", "Sun Token", 18, "sun-token"),
];

/** Moneda nativa de cada red → id de CoinGecko. */
export const NATIVE_COINGECKO: Record<string, string> = {
  bitcoin: "bitcoin",
  ethereum: "ethereum",
  arbitrum: "ethereum",
  optimism: "ethereum",
  base: "ethereum",
  polygon: "polygon-ecosystem-token",
  bsc: "binancecoin",
  solana: "solana",
  litecoin: "litecoin",
  dogecoin: "dogecoin",
  xrp: "ripple",
  tron: "tron",
};
