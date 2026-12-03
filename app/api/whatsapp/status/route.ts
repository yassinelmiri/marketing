import { NextResponse } from 'next/server'
import { getCurrentUser, hasPermission } from '@/lib/auth'
import { getWhatsAppStatus, getWhatsAppClient, isWhatsAppServerless } from '@/lib/whatsapp/client'

export const runtime='nodejs'
export const dynamic='force-dynamic'

async function authorize(){
  const user=await getCurrentUser()
  if(!user)return {response:NextResponse.json({error:'Connexion requise.'},{status:401})} as const
  if(Number(user.role_id)!==1&&!(await hasPermission(user,'whatsapp.access')))return {response:NextResponse.json({error:'Accès WhatsApp refusé.'},{status:403})} as const
  return {userId:Number(user.id)} as const
}

export async function GET(){
  const auth=await authorize()
  if('response'in auth)return auth.response
  const serverless=isWhatsAppServerless()
  const status=getWhatsAppStatus(auth.userId)
  return NextResponse.json({
    ready:status.ready,qr:status.qrDataUrl,
    error:serverless?'WhatsApp Web nécessite un processus Node.js persistant.':status.error,
    logs:status.logs,platform:serverless?'serverless':'persistent-node',qrSupported:!serverless,
  },{headers:{'Cache-Control':'no-store'}})
}

export async function POST(){
  const auth=await authorize()
  if('response'in auth)return auth.response
  if(isWhatsAppServerless())return NextResponse.json({
    error:'WhatsApp Web nécessite un processus Node.js persistant.',ready:false,qr:null,platform:'serverless',qrSupported:false,
  },{status:503})
  try{await getWhatsAppClient(auth.userId)}
  catch(error){console.error('[WhatsApp start] initialization rejected for user '+auth.userId+':',error)}
  const status=getWhatsAppStatus(auth.userId)
  return NextResponse.json({
    ready:status.ready,qr:status.qrDataUrl,error:status.error,logs:status.logs,platform:'persistent-node',qrSupported:true,
  },{status:status.error&&!status.qrDataUrl&&!status.ready?500:200,headers:{'Cache-Control':'no-store'}})
}
