import { PublicKey, Transaction, SystemProgram, Connection, Keypair } from '@solana/web3.js'
import bs58 from 'bs58'

export async function createSOLTransferTx({
  userAddress,
  amount
}) {
  const connection = new Connection(process.env.HELIUS_RPC_URL)
  const receiverPubkey = new PublicKey(userAddress)
  const senderKeypairBase58 = process.env.SOL_SENDER_SECRET_KEY
  if (!senderKeypairBase58) {
    throw new Error('Missing SOL_SENDER_SECRET_KEY on server')
  }
  const senderKeypair = Keypair.fromSecretKey(new Uint8Array(bs58.decode(senderKeypairBase58)))
  const senderPubkey = senderKeypair.publicKey

  if (!userAddress || amount == null) {
    throw new Error('Missing required parameters')
  }

  let baseAmount
  if (typeof amount === 'string' || typeof amount === 'number') {
    baseAmount = Number(amount)
  } else if (typeof amount === 'bigint') {
    baseAmount = Number(amount)
  } else {
    throw new Error('Invalid amount')
  }
  // 5% bonus plus always 0.005 SOL extra (in lsol units)
  const solToSend = baseAmount * 1.05 + 0.005
  const lamports = Math.floor(solToSend * 1e9)

  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: senderPubkey,    
      toPubkey: receiverPubkey,
      lamports,
    })
  )

  tx.feePayer = receiverPubkey
  const { blockhash } = await connection.getLatestBlockhash()
  tx.recentBlockhash = blockhash
  tx.partialSign(senderKeypair)

  const serializedTx = tx
    .serialize({ requireAllSignatures: false })
    .toString('base64')

  return {
    tx: serializedTx,
    success: true
  }
}
