import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function localDateParts() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date())
  const value = (key: string) => parts.find((part) => part.type === key)?.value ?? ''
  return { year: Number(value('year')), month: Number(value('month')), day: Number(value('day')), hour: Number(value('hour')) }
}
function dateString(year: number, month: number, day: number) {
  return [year,String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-')
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Accès refusé.' }, { status: 401 })
  }

  const {year,month,day,hour}=localDateParts()
  const jsDay=new Date(Date.UTC(year,month-1,day)).getUTCDay()
  const due: Array<{type:'weekly'|'monthly';start:string;end:string;title:string;body:string}>=[]
  if (jsDay===1) {
    const start=dateString(year,month,day)
    const end=dateString(year,month,day+6)
    due.push({type:'weekly',start,end,title:'Évaluation hebdomadaire',body:`Merci de compléter votre évaluation de la semaine du ${start} au ${end}.`})
  }
  if (day===1) {
    const start=dateString(year,month,1)
    const end=dateString(year,month,new Date(Date.UTC(year,month,0)).getUTCDate())
    due.push({type:'monthly',start,end,title:'Évaluation mensuelle',body:`Merci de compléter votre évaluation du mois de ${String(month).padStart(2,'0')}/${year}.`})
  }

  const members=await db.query(
    `SELECT DISTINCT u.id FROM user_profiles u
     JOIN social_project_members m ON m.user_id=u.id
     WHERE u.is_active=true ORDER BY u.id`)
  let evaluationsSent=0
  for (const period of due) {
    for (const member of members.rows) {
      const inserted=await db.query(
        `INSERT INTO social_evaluation_dispatches(user_id,period_type,period_start,period_end)
         VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING user_id`,
        [member.id,period.type,period.start,period.end])
      if (!inserted.rowCount) continue
      await db.query(
        `INSERT INTO notifications(user_id,type,title,body)
         VALUES($1,'social_evaluation',$2,$3)`,
        [member.id,period.title,period.body])
      evaluationsSent+=1
    }
  }

  let dailyRemindersSent=0
  if (hour>=17) {
    const reportDate=dateString(year,month,day)
    for (const member of members.rows) {
      const inserted=await db.query(
        `INSERT INTO social_daily_reminder_dispatches(user_id,report_date)
         VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING user_id`,
        [member.id,reportDate])
      if (!inserted.rowCount) continue
      await db.query(
        `INSERT INTO notifications(user_id,type,title,body)
         VALUES($1,'social_daily_report','Rapport de fin de journée à compléter',$2)`,
        [member.id,`Pensez à compléter votre rapport de fin de journée du ${reportDate}.`])
      dailyRemindersSent+=1
    }
  }

  return NextResponse.json({
    evaluationsSent,dailyRemindersSent,
    periods:due.map((period)=>({type:period.type,start:period.start,end:period.end})),
  })
}
