async function main() {
    const [deployer] = await ethers.getSigners();

    console.log("Deploying contracts with account:", deployer.address);

    // Deploy MockERC20 tokens
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    const tokenA = await MockERC20.deploy("Token A", "TKA");
    const tokenB = await MockERC20.deploy("Token B", "TKB");

    console.log("Token A deployed to:", tokenA.address);
    console.log("Token B deployed to:", tokenB.address);

    // Deploy DEX
    const DEX = await ethers.getContractFactory("DEX");
    const dex = await DEX.deploy(tokenA.address, tokenB.address);

    console.log("DEX deployed to:", dex.address);

    // Add initial liquidity
    const initialAmountA = ethers.utils.parseEther("1000");
    const initialAmountB = ethers.utils.parseEther("2000");

    await tokenA.approve(dex.address, initialAmountA);
    await tokenB.approve(dex.address, initialAmountB);

    const tx = await dex.addLiquidity(initialAmountA, initialAmountB);
    await tx.wait();

    console.log("Initial liquidity added:");
    console.log("  Token A:", ethers.utils.formatEther(initialAmountA), "TKA");
    console.log("  Token B:", ethers.utils.formatEther(initialAmountB), "TKB");

    const [reserveA, reserveB] = await dex.getReserves();
    const price = await dex.getPrice();

    console.log("\nPool Status:");
    console.log("  Reserve A:", ethers.utils.formatEther(reserveA), "TKA");
    console.log("  Reserve B:", ethers.utils.formatEther(reserveB), "TKB");
    console.log("  Price (B/A):", ethers.utils.formatEther(price));
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
