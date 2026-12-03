import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const runtime='nodejs'
export const dynamic='force-dynamic'
type RouteContext={params:Promise<{token:string}>}

async function findToken(token:string){
  if(!/^[0-9a-f-]{36}$/i.test(token))return null
  const result=await db.query('SELECT token,email,campaign_id,used_at FROM email_unsubscribe_tokens WHERE token=$1',[token])
  return result.rows[0]??null
}
function confirmationPage(){
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Désabonnement</title></head>
<body style="font-family:Arial,sans-serif;max-width:560px;margin:12vh auto;padding:24px;color:#172554;line-height:1.6">
<h1>Confirmer le désabonnement</h1><p>Confirmez votre choix pour ne plus recevoir nos campagnes e-mail.</p>
<form method="post"><button type="submit" style="border:0;border-radius:8px;padding:12px 20px;background:#4f46e5;color:white;font-weight:700;cursor:pointer">Confirmer mon désabonnement</button></form>
</body></html>`
}

export async function GET(_request:NextRequest,{params}:RouteContext){
  const {token}=await params
  const found=await findToken(token)
  if(!found)return new NextResponse('Lien de désabonnement invalide ou expiré.',{status:404})
  return new NextResponse(confirmationPage(),{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  }})
}

export async function POST(_request:NextRequest,{params}:RouteContext){
  const {token}=await params
  const found=await findToken(token)
  if(!found)return new NextResponse('Lien de désabonnement invalide ou expiré.',{status:404})
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const normalizedEmail=String(found.email).trim().toLowerCase()
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[normalizedEmail])
    const existing=await client.query('SELECT id FROM email_unsubscribes WHERE lower(email)=lower($1) ORDER BY unsubscribed_at DESC LIMIT 1 FOR UPDATE',[normalizedEmail])
    if(existing.rows[0]){
      await client.query(
        `UPDATE email_unsubscribes SET reason='Désabonnement depuis une campagne e-mail',
         campaign_id=$2,source='campaign',unsubscribed_at=now() WHERE id=$1`,
        [existing.rows[0].id,found.campaign_id],
      )
    }else{
      await client.query(
        `INSERT INTO email_unsubscribes (email,reason,campaign_id,source)
         VALUES ($1,'Désabonnement depuis une campagne e-mail',$2,'campaign')`,
        [normalizedEmail,found.campaign_id],
      )
    }
    await client.query('UPDATE email_unsubscribe_tokens SET used_at=COALESCE(used_at,now()) WHERE token=$1',[token])
    await client.query('COMMIT')
    return new NextResponse('Désabonnement confirmé. Cette adresse ne recevra plus nos campagnes e-mail.',{headers:{
      'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    }})
  }catch(error){
    await client.query('ROLLBACK')
    console.error('[email/unsubscribe] failed:',error)
    return new NextResponse('Impossible de traiter votre demande. Réessayez plus tard.',{status:500})
  }finally{client.release()}
}
