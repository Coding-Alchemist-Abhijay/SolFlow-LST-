'use client'
import { useState, useEffect } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { WalletMultiButton, WalletDisconnectButton } from '@solana/wallet-adapter-react-ui'
import '@solana/wallet-adapter-react-ui/styles.css'
import { Connection, PublicKey, LAMPORTS_PER_SOL, SystemProgram, Transaction } from '@solana/web3.js'
import Link from 'next/link'
import { Buffer } from 'buffer'
import { getAssociatedTokenAddressSync, createBurnInstruction , TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token"

if (typeof window !== 'undefined') {
  window.Buffer = Buffer
}

export default function Stake() {
  const { publicKey, connected, connecting , sendTransaction } = useWallet()
  const [activeTab, setActiveTab] = useState('stake')
  const [amount, setAmount] = useState('')
  const [balance, setBalance] = useState(0)
  const [lsolBalance, setLsolBalance] = useState(0)
  const [isLoading, setIsLoading] = useState(false)

  const [connection] = useState(() => new Connection("https://api.devnet.solana.com"))

  useEffect(() => {
    if (connected && publicKey && !connecting) {
      getBalances()
    }
  }, [connected, publicKey, connecting])

  const getBalances = async () => {
    if (!publicKey) return

    try {
      const pubkey = typeof publicKey === "string" ? new PublicKey(publicKey) : publicKey
      const solBalance = await connection.getBalance(pubkey);
      setBalance(solBalance / LAMPORTS_PER_SOL)

      const LSOL_MINT = new PublicKey('DisuMaCyhZzXQp31r9rSnVoHGat1yzmqTaS3UUawvpWY'); 
      const tokenAccounts = await connection.getParsedTokenAccountsByOwner(pubkey, {
        mint: LSOL_MINT
      });

      if (tokenAccounts.value.length > 0) {
        // Assume only one lsol ATA for each wallet
        const accountInfo = tokenAccounts.value[0].account.data;
        setLsolBalance(
          parseFloat(accountInfo.parsed.info.tokenAmount.uiAmountString || "0")
        );
      } else {
        setLsolBalance(0);
      }

    } catch (error) {
      console.error('Error fetching balances:', error)
    }
  }

  const STAKING_DESTINATION = 'J85TnCKPivFK57o9zNhvdQvPnGUSDStf3tB6FP3JLJwj'; 

  const handleStake = async () => {
    if(!publicKey) return
    if (!amount || parseFloat(amount) <= 0) return

    setIsLoading(true)
    try {
      // 1. Move SOL from user wallet to staking destination
      const lamports = Math.floor(parseFloat(amount) * LAMPORTS_PER_SOL);
      const destPubkey = new PublicKey(STAKING_DESTINATION);

      const transferTx = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: publicKey,
          toPubkey: destPubkey,
          lamports,
        })
      );
      transferTx.feePayer = publicKey;
      const { blockhash: transferBlockhash } = await connection.getLatestBlockhash();
      transferTx.recentBlockhash = transferBlockhash;

      const signature = await sendTransaction(transferTx, connection);
      await connection.confirmTransaction(signature, "confirmed");

      // 2. Request minting lsol after transfer
      const tokenMint = process.env.NEXT_PUBLIC_KEY;
      if (!tokenMint) {
        throw new Error('NEXT_PUBLIC_KEY is undefined on client');
      }
      const res = await fetch('/helius/mintLSOL', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          userAddress: typeof publicKey === "string" ? publicKey : publicKey?.toString(),
          mintPublicKey : tokenMint, 
          amount : amount, 
          decimals: 9, 
          skipATAIfExists : true,
        })
      }).then(res => res.json());
      if (!res.success || !res.tx) {
        throw new Error(res.error || 'Transaction not returned from server');
      }
      if (res) {
        // IMPORTANT : deserialize it first .. !
        const mintTx = Transaction.from(Buffer.from(res.tx, 'base64'))
        mintTx.feePayer = publicKey
        // Note: Don't refresh blockhash here - transaction is partially signed on server
        // Changing blockhash would invalidate the partial signature
        const mintSignature = await sendTransaction(mintTx, connection)
        await connection.confirmTransaction(mintSignature, "confirmed")
        alert(
          `Successfully staked ${amount} SOL, minted ${amount} LSOL!\n` +
          `SOL Transfer Signature: ${signature}\nLSOL Mint Signature: ${mintSignature}`
        );
      }

      setAmount('')
      getBalances()
    } catch (error) {
      console.log(error)
      alert('Staking failed. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleUnstake = async () => {
    if (!amount || parseFloat(amount) <= 0) return

    setIsLoading(true)
    try {
      const LSOL_MINT = new PublicKey('DisuMaCyhZzXQp31r9rSnVoHGat1yzmqTaS3UUawvpWY');
      const userAddress = typeof publicKey === "string" ? new PublicKey(publicKey) : publicKey;
      const userLSOLATA = await getAssociatedTokenAddressSync(LSOL_MINT, userAddress, false, TOKEN_2022_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID);
      const burnAmount = BigInt(Math.floor(parseFloat(amount) * Math.pow(10, 9))); // 9 decimals
      const burnIx = createBurnInstruction(
        userLSOLATA,
        LSOL_MINT,
        userAddress,
        burnAmount,
        [],
        TOKEN_2022_PROGRAM_ID
      );
      const burnTx = new Transaction().add(burnIx);
      burnTx.feePayer = userAddress;
      const { blockhash: burnBlockhash } = await connection.getLatestBlockhash();
      burnTx.recentBlockhash = burnBlockhash;
      const burnSignature = await sendTransaction(burnTx, connection);
      await connection.confirmTransaction(burnSignature, 'confirmed');

      const res = await fetch('/helius/mintSOL', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          userAddress: typeof publicKey === "string" ? publicKey : publicKey?.toString(),
          amount : amount,
        })
      }).then(res => res.json());

      if (!res.success || !res.tx) {
        throw new Error(res.error || 'Transaction not returned from server');
      }

      if (res) {
        const mintSOLTx = Transaction.from(Buffer.from(res.tx, 'base64'));
        // IMPORTANT: Do not mutate feePayer/blockhash; server may have partially signed.
        mintSOLTx.feePayer = userAddress;
        const mintSOLSignature = await sendTransaction(mintSOLTx, connection);
        await connection.confirmTransaction(mintSOLSignature, "confirmed");
        alert(
          `Successfully burned ${amount} lsol!\nLSOL Burn Signature: ${burnSignature}\n` +
          `Successfully unstaked ${amount} lsol!\nSOL Mint Signature: ${mintSOLSignature}`
        );
      }
      setAmount('')
      getBalances()
    } catch (error) {
      console.log(error)
      alert('Unstaking failed. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900">
      {/* Header */}
      <header className="relative z-10 px-6 py-8">
        <nav className="max-w-7xl mx-auto flex justify-between items-center">
          <Link href="/" className="flex items-center space-x-3 hover:opacity-80 transition-opacity">
            <div className="w-10 h-10 bg-gradient-to-r from-blue-500 to-cyan-500 rounded-xl flex items-center justify-center">
              <span className="text-white font-bold text-xl">SF</span>
            </div>
            <h1 className="text-2xl font-bold text-white">SolFlow</h1>
          </Link>
          <div className="flex items-center space-x-4">
            <Link
              href="/home"
              className="text-slate-300 hover:text-white transition-colors"
            >
              Home
            </Link>
            {/* WalletMultiButton will allow both connect and disconnect actions */}
            <WalletMultiButton className="!bg-gradient-to-r !from-blue-600 !to-cyan-600 !hover:from-blue-700 !hover:to-cyan-700 !text-white !font-semibold !rounded-xl !transition-all !duration-300 !transform !hover:scale-105" />
            {/* Show WalletDisconnectButton only if connected */}
            {connected && (
              <WalletDisconnectButton className="!ml-2 !bg-gradient-to-r !from-red-500 !to-pink-600 !hover:from-red-700 !hover:to-pink-700 !text-white !font-semibold !rounded-xl !transition-all !duration-300 !transform !hover:scale-105" />
            )}
          </div>
        </nav>
      </header>

      {/* Main Content */}
      <main className="relative z-10 px-6 py-16">
        <div className="max-w-4xl mx-auto">
          {/* Balance Cards */}
          {connected && (
            <div className="grid md:grid-cols-2 gap-6 mb-8">
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-2xl p-6 hover:bg-slate-800/70 transition-all duration-300 transform hover:scale-105">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-white">SOL Balance</h3>
                  <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-cyan-500 rounded-lg flex items-center justify-center">
                    <span className="text-white font-bold text-sm">◎</span>
                  </div>
                </div>
                <p className="text-3xl font-bold text-white">{balance.toFixed(4)}</p>
                <p className="text-slate-400 text-sm mt-1">Available to stake</p>
              </div>

              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-2xl p-6 hover:bg-slate-800/70 transition-all duration-300 transform hover:scale-105">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-white">lsol Balance</h3>
                  <div className="w-8 h-8 bg-gradient-to-r from-cyan-500 to-blue-500 rounded-lg flex items-center justify-center">
                    <span className="text-white font-bold text-sm">L</span>
                  </div>
                </div>
                <p className="text-3xl font-bold text-white">{lsolBalance.toFixed(4)}</p>
                <p className="text-slate-400 text-sm mt-1">Available to unstake</p>
              </div>
            </div>
          )}

          {/* Staking Card */}
          <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-3xl p-8 hover:bg-slate-800/70 transition-all duration-300">
            {/* Tab Switcher */}
            {connected && (
              <div className="flex bg-slate-900/50 rounded-xl p-1 mb-8">
                <button
                  onClick={() => setActiveTab('stake')}
                  className={`flex-1 py-3 px-6 rounded-lg font-semibold transition-all duration-300 ${
                    activeTab === 'stake'
                      ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-lg'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Stake SOL
                </button>
                <button
                  onClick={() => setActiveTab('unstake')}
                  className={`flex-1 py-3 px-6 rounded-lg font-semibold transition-all duration-300 ${
                    activeTab === 'unstake'
                      ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-lg'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Unstake lsol
                </button>
              </div>
            )}

            {/* Content */}
            {!connected ? (
              <div className="text-center py-12">
                <div className="w-16 h-16 bg-gradient-to-r from-blue-500 to-cyan-500 rounded-2xl flex items-center justify-center mx-auto mb-6">
                  <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                </div>
                <h3 className="text-2xl font-bold text-white mb-4">Connect Your Wallet</h3>
                <p className="text-slate-400 mb-8 max-w-md mx-auto">
                  Connect your Solana wallet to start staking and earning rewards through liquid staking.
                </p>
                <WalletMultiButton className="!bg-gradient-to-r !from-blue-600 !to-cyan-600 !hover:from-blue-700 !hover:to-cyan-700 !text-white !font-semibold !rounded-xl !px-8 !py-3 !transition-all !duration-300 !transform !hover:scale-105" />
              </div>
            ) : (
              <div>
                <div className="mb-8">
                  <h2 className="text-3xl font-bold text-white mb-2">
                    {activeTab === 'stake' ? 'Stake SOL' : 'Unstake lsol'}
                  </h2>
                  <p className="text-slate-400">
                    {activeTab === 'stake'
                      ? 'Convert your SOL into liquid lsol tokens and start earning rewards'
                      : 'Convert your lsol back to SOL with accumulated rewards (5% bonus)'
                    }
                  </p>
                </div>

                {/* Amount Input */}
                <div className="mb-8">
                  <label className="block text-white font-semibold mb-3">
                    Amount ({activeTab === 'stake' ? 'SOL' : 'lsol'})
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-slate-900/50 border border-slate-600 rounded-xl px-4 py-4 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-lg"
                    />
                    <div className="absolute right-4 top-1/2 transform -translate-y-1/2 flex items-center space-x-2">
                      <span className="text-slate-400">
                        {activeTab === 'stake' ? '◎' : 'L'}
                      </span>
                      <button
                        onClick={() => setAmount(activeTab === 'stake' ? balance.toString() : lsolBalance.toString())}
                        className="text-blue-400 hover:text-blue-300 text-sm font-semibold"
                      >
                        MAX
                      </button>
                    </div>
                  </div>
                </div>

                {/* Info */}
                <div className="bg-slate-900/30 rounded-xl p-4 mb-8">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-400">
                      {activeTab === 'stake' ? 'You will receive:' : 'You will receive:'}
                    </span>
                    <span className="text-white font-semibold">
                      {amount
                        ? activeTab === 'stake'
                          ? `${amount} lsol`
                          : `${(parseFloat(amount) * 1.05).toFixed(4)} SOL`
                        : '0'
                      }
                    </span>
                  </div>
                  {activeTab === 'unstake' && amount && (
                    <div className="flex justify-between items-center text-sm mt-2">
                      <span className="text-slate-400">Reward bonus:</span>
                      <span className="text-green-400 font-semibold">
                        +{(parseFloat(amount) * 0.05).toFixed(4)} SOL
                      </span>
                    </div>
                  )}
                </div>

                {/* Action Button */}
                <button
                  onClick={activeTab === 'stake' ? handleStake : handleUnstake}
                  disabled={!amount || parseFloat(amount) <= 0 || isLoading}
                  className={`w-full py-4 px-8 rounded-xl font-semibold text-lg transition-all duration-300 transform ${
                    !amount || parseFloat(amount) <= 0 || isLoading
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-700 hover:to-cyan-700 text-white hover:scale-105 hover:shadow-lg hover:shadow-blue-500/25'
                  }`}
                >
                  {isLoading ? (
                    <div className="flex items-center justify-center">
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></div>
                      Processing...
                    </div>
                  ) : (
                    activeTab === 'stake' ? 'Stake SOL' : 'Unstake lsol'
                  )}
                </button>

                {/* Terms */}
                <p className="text-slate-500 text-sm text-center mt-6">
                  By staking, you agree to our terms of service and understand the risks involved.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Background Elements */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl"></div>
        <div className="absolute top-1/2 -left-40 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl"></div>
        <div className="absolute -bottom-40 right-1/4 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl"></div>
      </div>
    </div>
  )
}
