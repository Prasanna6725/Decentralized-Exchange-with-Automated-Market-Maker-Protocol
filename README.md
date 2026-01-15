# DEX AMM Project

## Overview

This is a simplified Decentralized Exchange (DEX) implementation using the Automated Market Maker (AMM) model, similar to Uniswap V2. The DEX enables users to add and remove liquidity from trading pairs, receive LP (Liquidity Provider) tokens, and swap between ERC-20 tokens using the constant product formula (x * y = k). All trades include a 0.3% fee that is distributed to liquidity providers.

## Features

- **Initial and subsequent liquidity provision** - Users can become liquidity providers by depositing equal value of two tokens
- **Liquidity removal with proportional share calculation** - Users can redeem their LP tokens to withdraw their share of the pool
- **Token swaps using constant product formula (x * y = k)** - Traders can swap between token pairs with predictable pricing
- **0.3% trading fee for liquidity providers** - All trades contribute a 0.3% fee that benefits liquidity providers proportionally
- **LP token minting and burning** - Automatic tracking of liquidity provider shares through internal LP token accounting

## Architecture

### Contract Structure

The DEX consists of two main smart contracts:

1. **DEX.sol** - The core AMM contract that manages:
   - Liquidity pool reserves (reserveA, reserveB)
   - Liquidity provider shares (internal LP token tracking)
   - Constant product formula implementation
   - Fee calculation and distribution
   - ReentrancyGuard for security

2. **MockERC20.sol** - A test ERC-20 token contract with minting capability

### Key Design Decisions

- **LP Tokens Internally Tracked** - Rather than using a separate ERC-20 contract for LP tokens, the DEX tracks liquidity provider shares using an internal mapping. This simplifies the contract and reduces deployment costs.

- **ReentrancyGuard Integration** - All state-changing functions use OpenZeppelin's ReentrancyGuard to prevent reentrancy attacks.

- **SafeERC20 for Token Transfers** - All token transfers use OpenZeppelin's SafeERC20 to handle non-standard ERC-20 implementations safely.

- **First Provider Sets Initial Price** - The first liquidity provider can set any ratio, with subsequent providers required to match the existing price ratio (or provide proportional amounts).

## Mathematical Implementation

### Constant Product Formula: x * y = k

The core principle of our AMM is that the product of reserves must remain constant (ignoring fees):

```
reserveA * reserveB = k (constant)
```

When a swap occurs:
- Input tokens are added to the pool
- Output tokens are removed from the pool
- The product must increase or stay the same (due to fee accumulation)

### Fee Calculation

A 0.3% fee is deducted from every trade:

```
amountInWithFee = amountIn * 997  (deducts 0.3%)
numerator = amountInWithFee * reserveOut
denominator = (reserveIn * 1000) + amountInWithFee
amountOut = numerator / denominator
```

The fee remains in the pool, automatically increasing the reserves proportionally for all liquidity providers.

### LP Token Minting

**For the first liquidity provider:**
```
liquidityMinted = sqrt(amountA * amountB)
```

This geometric mean ensures the first provider receives a proportional share based on the geometric product of their contribution.

**For subsequent providers:**
```
liquidityA = (amountA * totalLiquidity) / reserveA
liquidityB = (amountB * totalLiquidity) / reserveB
liquidityMinted = min(liquidityA, liquidityB)
```

The minimum ensures that subsequent providers maintain the existing price ratio. Any excess tokens can be handled by the caller.

**For liquidity removal:**
```
amountA = (liquidityBurned * reserveA) / totalLiquidity
amountB = (liquidityBurned * reserveB) / totalLiquidity
```

## Setup Instructions

### Prerequisites

- Docker and Docker Compose installed
- Git
- Node.js 18+ (for local development without Docker)

### Installation

1. Clone the repository:
```bash
git clone https://github.com/Prasanna6725/Decentralized-Exchange-with-Automated-Market-Maker-Protocol.git
cd dex-amm
```

2. Start Docker environment:
```bash
docker-compose up -d
```

3. Compile contracts:
```bash
docker-compose exec app npm run compile
```

4. Run tests:
```bash
docker-compose exec app npm test
```

5. Check coverage:
```bash
docker-compose exec app npm run coverage
```

6. Stop Docker:
```bash
docker-compose down
```

### Running Tests Locally (without Docker)

```bash
npm install
npm run compile
npm test
```

## Contract Addresses

This is a reference implementation and has not been deployed to any public testnet. Deployment would require:
- Selecting a blockchain (Ethereum, Polygon, Arbitrum, etc.)
- Setting up a deployment wallet with testnet funds
- Running the deployment script with appropriate network configuration

For testing and development, all tests run on Hardhat's local network (chainId: 31337).

## Known Limitations

1. **Single Trading Pair** - Each DEX instance supports only one trading pair. Multiple pairs would require multiple DEX instances.

2. **No Price Oracles** - Prices are derived solely from pool reserves. In production, external oracle integration would be recommended for flash loan resistance.

3. **Integer Arithmetic** - Solidity uses integer division, which can cause minor rounding losses in edge cases with very small amounts.

4. **No Deadline Protection** - Swaps do not include deadline parameters. Production implementations should add this for time-bound transaction security.

5. **No Slippage Protection** - Users should implement slippage checks at the application layer rather than in the contract.

6. **Simplified LP Token Model** - LP shares are tracked internally rather than as transferable ERC-20 tokens. Production DEXs typically issue transferable LP tokens.

## Security Considerations

### Implemented Protections

1. **ReentrancyGuard** - All external state-changing functions are protected against reentrancy attacks through the use of OpenZeppelin's ReentrancyGuard pattern.

2. **SafeERC20 Usage** - Token transfers use SafeERC20 to handle non-standard implementations that may not return boolean values or may use transfer hooks.

3. **Input Validation** - All public functions validate inputs:
   - Amounts must be greater than 0
   - Reserves must be sufficient for withdrawals and swaps
   - Liquidity removal cannot exceed available balance

4. **No Self-Destruct** - The contract does not implement self-destruct, preventing accidental fund loss.

5. **Access Control** - All functions are public/external without special access restrictions, maintaining permissionless operation as intended for a DEX.

### Potential Improvements for Production

1. **Flash Loan Protection** - Implement oracle-based price checks or time-locked operations
2. **Pause Mechanism** - Add ability to pause swaps during emergencies
3. **Governance** - Implement DAO governance for fee adjustments and contract upgrades
4. **Multi-Pair Support** - Factory pattern for creating multiple trading pairs
5. **Slippage Protection** - minAmountOut parameters for user protection
6. **Deadline Parameters** - Time-bound transactions to prevent mempool manipulation

## Testing

The test suite includes 25+ comprehensive test cases covering:

- **Liquidity Management** (8 tests) - Adding/removing liquidity, LP token minting, edge cases
- **Token Swaps** (8 tests) - Swap execution, fee calculations, reserve updates, price impacts
- **Price Calculations** (3 tests) - Initial and updated prices, edge cases
- **Fee Distribution** (2 tests) - Fee accumulation and proportional distribution
- **Edge Cases** (3 tests) - Small/large amounts, unauthorized access
- **Events** (3 tests) - Proper event emission with correct parameters

Run tests with:
```bash
npm test
```

Check coverage with:
```bash
npm run coverage
```

Target coverage: ≥80% of contract code
