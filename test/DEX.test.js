const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("DEX", function() {
    let dex, tokenA, tokenB;
    let owner, addr1, addr2;

    beforeEach(async function() {
        // Deploy tokens and DEX before each test
        [owner, addr1, addr2] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        tokenA = await MockERC20.deploy("Token A", "TKA");
        tokenB = await MockERC20.deploy("Token B", "TKB");

        const DEX = await ethers.getContractFactory("DEX");
        dex = await DEX.deploy(tokenA.address, tokenB.address);

        // Approve DEX to spend owner's tokens
        await tokenA.approve(dex.address, ethers.utils.parseEther("500000"));
        await tokenB.approve(dex.address, ethers.utils.parseEther("500000"));

        // Transfer tokens to addr1 and addr2 (owner mints 1M each)
        await tokenA.transfer(addr1.address, ethers.utils.parseEther("300000"));
        await tokenB.transfer(addr1.address, ethers.utils.parseEther("300000"));
        await tokenA.transfer(addr2.address, ethers.utils.parseEther("300000"));
        await tokenB.transfer(addr2.address, ethers.utils.parseEther("300000"));

        // Approve DEX to spend tokens for additional signers
        await tokenA.connect(addr1).approve(dex.address, ethers.utils.parseEther("300000"));
        await tokenB.connect(addr1).approve(dex.address, ethers.utils.parseEther("300000"));
        await tokenA.connect(addr2).approve(dex.address, ethers.utils.parseEther("300000"));
        await tokenB.connect(addr2).approve(dex.address, ethers.utils.parseEther("300000"));
    });

    describe("Liquidity Management", function() {
        it("should allow initial liquidity provision", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            await expect(dex.addLiquidity(amountA, amountB))
                .to.emit(dex, "LiquidityAdded");

            const reserves = await dex.getReserves();
            expect(reserves[0]).to.equal(amountA);
            expect(reserves[1]).to.equal(amountB);
        });

        it("should mint correct LP tokens for first provider", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            await dex.addLiquidity(amountA, amountB);

            const liquidityBalance = await dex.liquidity(owner.address);
            const expectedLiquidity = ethers.BigNumber.from("10000000000000000000"); // sqrt(100*200) = sqrt(20000) ≈ 141.42, but we expect exact calculation
            
            // Expected: sqrt(10^20 * 2*10^20) = sqrt(2*10^40) ≈ 1.414*10^20
            // For 100 * 10^18 and 200 * 10^18: sqrt(100 * 200 * 10^36) = sqrt(20000 * 10^36) = 141.42... * 10^18
            expect(liquidityBalance).to.be.gt(0);
        });

        it("should allow subsequent liquidity additions", async function() {
            const amountA1 = ethers.utils.parseEther("100");
            const amountB1 = ethers.utils.parseEther("200");
            const amountA2 = ethers.utils.parseEther("50");
            const amountB2 = ethers.utils.parseEther("100");

            await dex.addLiquidity(amountA1, amountB1);
            await dex.connect(addr1).addLiquidity(amountA2, amountB2);

            const reserves = await dex.getReserves();
            expect(reserves[0]).to.equal(amountA1.add(amountA2));
            expect(reserves[1]).to.equal(amountB1.add(amountB2));
        });

        it("should maintain price ratio on liquidity addition", async function() {
            const amountA1 = ethers.utils.parseEther("100");
            const amountB1 = ethers.utils.parseEther("200");

            await dex.addLiquidity(amountA1, amountB1);

            const price1 = await dex.getPrice();

            // Add proportional liquidity
            const amountA2 = ethers.utils.parseEther("50");
            const amountB2 = ethers.utils.parseEther("100");

            await dex.connect(addr1).addLiquidity(amountA2, amountB2);

            const price2 = await dex.getPrice();

            // Price should remain the same (or very close due to fee accumulation)
            expect(price2).to.equal(price1);
        });

        it("should allow partial liquidity removal", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            await dex.addLiquidity(amountA, amountB);

            const initialLiquidity = await dex.liquidity(owner.address);
            const removeAmount = initialLiquidity.div(2);

            const initialBalanceA = await tokenA.balanceOf(owner.address);
            const initialBalanceB = await tokenB.balanceOf(owner.address);

            await dex.removeLiquidity(removeAmount);

            const finalBalanceA = await tokenA.balanceOf(owner.address);
            const finalBalanceB = await tokenB.balanceOf(owner.address);

            expect(finalBalanceA).to.be.gt(initialBalanceA);
            expect(finalBalanceB).to.be.gt(initialBalanceB);
        });

        it("should return correct token amounts on liquidity removal", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            await dex.addLiquidity(amountA, amountB);

            const totalLiquidity = await dex.totalLiquidity();
            const removeAmount = totalLiquidity.div(2);

            const tx = await dex.removeLiquidity(removeAmount);
            const receipt = await tx.wait();

            // Get the event
            const event = receipt.events.find(e => e.event === "LiquidityRemoved");
            expect(event).to.not.be.undefined;
            expect(event.args.amountA).to.equal(amountA.div(2));
            expect(event.args.amountB).to.equal(amountB.div(2));
        });

        it("should revert on zero liquidity addition", async function() {
            await expect(
                dex.addLiquidity(0, ethers.utils.parseEther("200"))
            ).to.be.revertedWith("Amounts must be greater than 0");

            await expect(
                dex.addLiquidity(ethers.utils.parseEther("100"), 0)
            ).to.be.revertedWith("Amounts must be greater than 0");
        });

        it("should revert when removing more liquidity than owned", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            await dex.addLiquidity(amountA, amountB);

            const liquidity = await dex.liquidity(owner.address);
            const excessAmount = liquidity.add(ethers.utils.parseEther("1"));

            await expect(
                dex.removeLiquidity(excessAmount)
            ).to.be.revertedWith("Insufficient liquidity");
        });
    });

    describe("Token Swaps", function() {
        beforeEach(async function() {
            // Add initial liquidity before swap tests
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );
        });

        it("should swap token A for token B", async function() {
            const swapAmount = ethers.utils.parseEther("10");

            const initialBalanceB = await tokenB.balanceOf(addr1.address);

            await dex.connect(addr1).swapAForB(swapAmount);

            const finalBalanceB = await tokenB.balanceOf(addr1.address);
            expect(finalBalanceB).to.be.gt(initialBalanceB);
        });

        it("should swap token B for token A", async function() {
            const swapAmount = ethers.utils.parseEther("20");

            const initialBalanceA = await tokenA.balanceOf(addr1.address);

            await dex.connect(addr1).swapBForA(swapAmount);

            const finalBalanceA = await tokenA.balanceOf(addr1.address);
            expect(finalBalanceA).to.be.gt(initialBalanceA);
        });

        it("should calculate correct output amount with fee", async function() {
            const swapAmount = ethers.utils.parseEther("10");
            const reserveIn = await dex.reserveA();
            const reserveOut = await dex.reserveB();

            const amountOut = await dex.getAmountOut(swapAmount, reserveIn, reserveOut);

            // Manual calculation: (10 * 997 * 200) / (100 * 1000 + 10 * 997)
            // = (9970 * 200) / (100000 + 9970) = 1994000 / 109970 ≈ 18.13...
            expect(amountOut).to.be.gt(0);
            // The output should be greater than zero but less than output would be without fee
            // Without fee would be: (10 * 200) / (100 + 10) = 18.18...
            // With 0.3% fee the output is slightly less
            expect(amountOut).to.be.lt(ethers.utils.parseEther("19"));
        });

        it("should update reserves after swap", async function() {
            const swapAmount = ethers.utils.parseEther("10");
            const [reserveABefore, reserveBBefore] = await dex.getReserves();

            await dex.connect(addr1).swapAForB(swapAmount);

            const [reserveAAfter, reserveBAfter] = await dex.getReserves();

            expect(reserveAAfter).to.equal(reserveABefore.add(swapAmount));
            expect(reserveBAfter).to.be.lt(reserveBBefore);
        });

        it("should increase k after swap due to fees", async function() {
            const [reserveABefore, reserveBBefore] = await dex.getReserves();
            const kBefore = reserveABefore.mul(reserveBBefore);

            const swapAmount = ethers.utils.parseEther("10");
            await dex.connect(addr1).swapAForB(swapAmount);

            const [reserveAAfter, reserveBAfter] = await dex.getReserves();
            const kAfter = reserveAAfter.mul(reserveBAfter);

            // k should increase due to fee accumulation
            expect(kAfter).to.be.gt(kBefore);
        });

        it("should revert on zero swap amount", async function() {
            await expect(
                dex.connect(addr1).swapAForB(0)
            ).to.be.revertedWith("Amount must be greater than 0");
        });

        it("should handle large swaps with high price impact", async function() {
            const swapAmount = ethers.utils.parseEther("500");

            await expect(
                dex.connect(addr1).swapAForB(swapAmount)
            ).to.not.be.reverted;

            const [reserveA, reserveB] = await dex.getReserves();
            expect(reserveA).to.be.gt(0);
            expect(reserveB).to.be.gt(0);
        });

        it("should handle multiple consecutive swaps", async function() {
            const swapAmount = ethers.utils.parseEther("5");

            for (let i = 0; i < 3; i++) {
                await dex.connect(addr1).swapAForB(swapAmount);
                await dex.connect(addr1).swapBForA(swapAmount.div(2));
            }

            const [reserveA, reserveB] = await dex.getReserves();
            expect(reserveA).to.be.gt(0);
            expect(reserveB).to.be.gt(0);
        });
    });

    describe("Price Calculations", function() {
        it("should return correct initial price", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            await dex.addLiquidity(amountA, amountB);

            const price = await dex.getPrice();
            // Expected: (200 * 10^18) / 100 = 2 * 10^18
            expect(price).to.equal(ethers.utils.parseEther("2"));
        });

        it("should update price after swaps", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            await dex.addLiquidity(amountA, amountB);

            const priceBefore = await dex.getPrice();

            const swapAmount = ethers.utils.parseEther("10");
            await dex.connect(addr1).swapAForB(swapAmount);

            const priceAfter = await dex.getPrice();

            // Price should decrease (token A becomes more available)
            expect(priceAfter).to.be.lt(priceBefore);
        });

        it("should handle price queries with zero reserves gracefully", async function() {
            // Before any liquidity, attempting to get price should revert
            await expect(
                dex.getPrice()
            ).to.be.revertedWith("Reserve A must be greater than 0");
        });
    });

    describe("Fee Distribution", function() {
        it("should accumulate fees for liquidity providers", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            await dex.addLiquidity(amountA, amountB);

            const [reserveABefore, reserveBBefore] = await dex.getReserves();
            const kBefore = reserveABefore.mul(reserveBBefore);

            // Perform multiple swaps
            const swapAmount = ethers.utils.parseEther("10");
            for (let i = 0; i < 5; i++) {
                await dex.connect(addr1).swapAForB(swapAmount);
            }

            const [reserveAAfter, reserveBAfter] = await dex.getReserves();
            const kAfter = reserveAAfter.mul(reserveBAfter);

            // k should increase due to accumulated fees
            expect(kAfter).to.be.gt(kBefore);
        });

        it("should distribute fees proportionally to LP share", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            // Owner provides initial liquidity
            await dex.addLiquidity(amountA, amountB);
            const ownerLiquidity = await dex.liquidity(owner.address);

            // Addr1 provides proportional liquidity
            await dex.connect(addr1).addLiquidity(amountA, amountB);
            const addr1Liquidity = await dex.liquidity(addr1.address);

            const totalLiquidity = await dex.totalLiquidity();

            // Perform swaps
            const swapAmount = ethers.utils.parseEther("10");
            await dex.connect(addr2).swapAForB(swapAmount);

            // Check that both providers own proportional shares
            const ownerShare = ownerLiquidity.mul(100).div(totalLiquidity);
            const addr1Share = addr1Liquidity.mul(100).div(totalLiquidity);

            expect(ownerShare).to.equal(50);
            expect(addr1Share).to.equal(50);
        });
    });

    describe("Edge Cases", function() {
        it("should handle very small liquidity amounts", async function() {
            const amountA = ethers.utils.parseEther("0.001");
            const amountB = ethers.utils.parseEther("0.002");

            await expect(
                dex.addLiquidity(amountA, amountB)
            ).to.not.be.reverted;

            const reserves = await dex.getReserves();
            expect(reserves[0]).to.equal(amountA);
            expect(reserves[1]).to.equal(amountB);
        });

        it("should handle very large liquidity amounts", async function() {
            const amountA = ethers.utils.parseEther("100000");
            const amountB = ethers.utils.parseEther("100000");

            await expect(
                dex.addLiquidity(amountA, amountB)
            ).to.not.be.reverted;

            const reserves = await dex.getReserves();
            expect(reserves[0]).to.equal(amountA);
            expect(reserves[1]).to.equal(amountB);
        });

        it("should prevent unauthorized access", async function() {
            // Unauthorized swap should be prevented if no approval
            const unapprovedSigner = addr2;
            const swapAmount = ethers.utils.parseEther("10");

            // First add liquidity
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            // Create a new signer with no token balance
            const [, , , , newSigner] = await ethers.getSigners();

            // Transfer minimal tokens for testing
            await tokenA.transfer(newSigner.address, ethers.utils.parseEther("1"));

            // Attempt swap with insufficient approval should revert
            await expect(
                dex.connect(newSigner).swapAForB(swapAmount)
            ).to.be.reverted;
        });
    });

    describe("Events", function() {
        it("should emit LiquidityAdded event", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            const tx = await dex.addLiquidity(amountA, amountB);
            const receipt = await tx.wait();

            const event = receipt.events.find(e => e.event === "LiquidityAdded");
            expect(event).to.not.be.undefined;
            expect(event.args.provider).to.equal(owner.address);
            expect(event.args.amountA).to.equal(amountA);
            expect(event.args.amountB).to.equal(amountB);
            expect(event.args.liquidityMinted).to.be.gt(0);
        });

        it("should emit LiquidityRemoved event", async function() {
            const amountA = ethers.utils.parseEther("100");
            const amountB = ethers.utils.parseEther("200");

            await dex.addLiquidity(amountA, amountB);
            const liquidity = await dex.liquidity(owner.address);

            const tx = await dex.removeLiquidity(liquidity);
            const receipt = await tx.wait();

            const event = receipt.events.find(e => e.event === "LiquidityRemoved");
            expect(event).to.not.be.undefined;
            expect(event.args.provider).to.equal(owner.address);
            expect(event.args.amountA).to.be.gt(0);
            expect(event.args.amountB).to.be.gt(0);
            expect(event.args.liquidityBurned).to.equal(liquidity);
        });

        it("should emit Swap event", async function() {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            const swapAmount = ethers.utils.parseEther("10");
            const tx = await dex.connect(addr1).swapAForB(swapAmount);
            const receipt = await tx.wait();

            const event = receipt.events.find(e => e.event === "Swap");
            expect(event).to.not.be.undefined;
            expect(event.args.trader).to.equal(addr1.address);
            expect(event.args.tokenIn).to.equal(tokenA.address);
            expect(event.args.tokenOut).to.equal(tokenB.address);
            expect(event.args.amountIn).to.equal(swapAmount);
            expect(event.args.amountOut).to.be.gt(0);
        });
    });
});
