import { db } from '@/lib/db'

export type BackgroundJobStatus='queued'|'processing'|'completed'|'failed'|'cancelled'
export type BackgroundJob={
  id:string;module:string;job_type:string;title:string;status:BackgroundJobStatus
  progress:number;processed_items:number;total_items:number|null
  payload:Record<string,unknown>;result:unknown;logs:unknown[]
  error_message:string|null;created_by:number|null;attempts:number;max_attempts:number
  created_at:string;updated_at:string;started_at:string|null;finished_at:string|null
}

export async function appendJobLog(jobId:string,level:'info'|'warn'|'error',message:string){
  const entry={at:new Date().toISOString(),level,message:message.slice(0,1000)}
  const result=await db.query(
    `UPDATE background_jobs SET logs=(CASE WHEN jsonb_typeof(logs)='array' THEN logs ELSE '[]'::jsonb END)||$2::jsonb,
      updated_at=$3 WHERE id=$1 RETURNING id`,
    [jobId,JSON.stringify([entry]),entry.at],
  )
  if(!result.rowCount)throw new Error('Job introuvable.')
}

export async function createBackgroundJob(input:{
  module:string;job_type:string;title:string;payload?:Record<string,unknown>
  created_by?:number;priority?:number;available_at?:string
}){
  const result=await db.query(
    `INSERT INTO background_jobs (module,job_type,title,payload,created_by,priority,available_at)
     VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7) RETURNING id`,
    [input.module,input.job_type,input.title.slice(0,160),JSON.stringify(input.payload??{}),input.created_by??null,input.priority??0,input.available_at??new Date()],
  )
  return String(result.rows[0].id)
}
