import { NextResponse } from 'next/server'
import { createSOLTransferTx } from '@/app/lib/helpers/SOLMint'

export async function POST(req) {
  try {
    const body = await req.json();
    const {userAddress, amount} = body;
    const result = await createSOLTransferTx({
      userAddress,
      amount,
    });
    console.log('API response:', result)
    return NextResponse.json({ success: true, result : result.success , tx : result.tx});
  } catch (error) {
    return NextResponse.json({ success: false, error: error?.message || 'Minting failed' }, { status: 500 });
  }
}