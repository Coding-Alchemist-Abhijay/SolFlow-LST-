import { NextResponse } from 'next/server'
import { createATAAndMintTo } from '@/app/lib/helpers/LSOLMint'

export async function POST(req) {
  try {
    const body = await req.json();
    const {userAddress, mintPublicKey, amount, decimals, skipATAIfExists } = body;
    const result = await createATAAndMintTo({
      userAddress,
      mintPublicKey,
      amount,
      decimals,
      skipATAIfExists
    });
    console.log('API response:', result)
    return NextResponse.json({ success: true, result : result.success , tx : result.tx});
  } catch (error) {
    return NextResponse.json({ success: false, error: error?.message || 'Minting failed' }, { status: 500 });
  }
}
