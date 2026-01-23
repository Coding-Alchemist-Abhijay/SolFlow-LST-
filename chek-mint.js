const { Connection, PublicKey } = require('@solana/web3.js')
const { getMint, TOKEN_2022_PROGRAM_ID } = require('@solana/spl-token')

const RPC = 'https://api.devnet.solana.com'
const MINT = 'DisuMaCyhZzXQp31r9rSnVoHGat1yzmqTaS3UUawvpWY'

async function main() {
  const connection = new Connection(RPC, 'confirmed')

  const mint = await getMint(
    connection,
    new PublicKey(MINT),
    undefined,                 // commitment
    TOKEN_2022_PROGRAM_ID      // 🔥 THIS FIXES IT
  )

  console.log('Mint authority:', mint.mintAuthority?.toBase58())
  console.log('Freeze authority:', mint.freezeAuthority?.toBase58())
  console.log('Decimals:', mint.decimals)
}

main().catch(console.error)
