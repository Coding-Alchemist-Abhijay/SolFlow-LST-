import {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountInstruction,
  createMintToInstruction,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID
} from '@solana/spl-token'
import { PublicKey, Transaction , Connection, Keypair} from '@solana/web3.js'
import bs58 from 'bs58'

export async function createATAAndMintTo({
  userAddress,
  mintPublicKey,
  amount,      
  decimals = 9,    
  skipATAIfExists = true
}) {
  const connection = new Connection(process.env.HELIUS_RPC_URL)
  const userPubkey = new PublicKey(userAddress)
  const mintPubkey = new PublicKey(mintPublicKey) 
  const mintAuthority = Keypair.fromSecretKey(
    new Uint8Array(bs58.decode(process.env.MINT_AUTHORITY))
  )  
  if(!connection) throw new Error('Connection to helius rpc url failed');
  if (!userAddress || !mintPublicKey || amount == null || decimals == null) {
    throw new Error('Missing required parameters')
  }

  // 1. Derive the associated token address (ATA)
  const associatedToken = getAssociatedTokenAddressSync(
    mintPubkey,
    userPubkey,
    false, // allowOwnerOffCurve
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  )

  // 2. Optionally check if ATA exists
  let ataExists = false
  if (skipATAIfExists) {
    const accountInfo = await connection.getAccountInfo(associatedToken)
    ataExists = !!accountInfo
  }

  // 3. Build the transaction (create ATA if not exists and always add mintTo)
  const tx = new Transaction()
  if (!ataExists) {
    tx.add(
      createAssociatedTokenAccountInstruction(
        userPubkey,           // payer
        associatedToken,            // ata
        userPubkey,           // owner
        mintPubkey,              // mint
        TOKEN_2022_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID
      )
    )
  }

  // 4. Amount conversion: UI/display amount => natural units
  let amountToMint
  if (typeof amount === 'string' || typeof amount === 'number') {
    amountToMint = BigInt(Math.floor(Number(amount) * (10 ** decimals)))
  } else if (typeof amount === 'bigint') {
    amountToMint = amount
  } else {
    throw new Error('Invalid amount')
  }

  tx.add(
    createMintToInstruction(
      mintPubkey,
      associatedToken,
      mintAuthority.publicKey,
      amountToMint,
      [],
      TOKEN_2022_PROGRAM_ID
    )
  )

    tx.feePayer = userPubkey
    const { blockhash } = await connection.getLatestBlockhash()
    tx.recentBlockhash = blockhash
    // very important the keypair which is the mint authority must be the signer since this is a wallet based so signing must also be done by wallet on client side for security reasons so we partial sign with keypair 
    tx.partialSign(mintAuthority)
    // IMPORTANT --> Transaction can't be return from server to client like this we need to serialize it first ..!
    const serializedTx = tx
        .serialize({ requireAllSignatures: false })
        .toString('base64')
  
  return {
    associatedTokenAddress: associatedToken,
    tx : serializedTx,
    success : true,
  }
}