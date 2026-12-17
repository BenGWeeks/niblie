import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, household, HttpError, requireAdmin, sameOrigin } from "@/lib/access";
import { db } from "@/lib/db";
import { devices } from "@/lib/schema";
const detailInput=z.object({ip:z.string().optional(),firmware:z.string().optional(),hardwareVersion:z.string().optional(),capturedAt:z.string().optional(),online:z.boolean().optional(),nextFeedingTime:z.string().optional(),nextFeedingQuantity:z.number().optional(),portionUnit:z.string().optional(),feedingPlans:z.array(z.object({label:z.string().max(80),time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),days:z.array(z.enum(["Mon","Tue","Wed","Thu","Fri","Sat","Sun"])).max(7),amount:z.number().min(0).max(1000),unit:z.string().max(40)})).max(48).optional(),scheduleSource:z.enum(["petlibro-app-read-only"]).optional(),latestFeed:z.object({time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),status:z.enum(["failed","success"])}).optional()});
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const ctx=await household(request.headers);
    const [device]=await db.select().from(devices).where(and(eq(devices.id,(await params).id),eq(devices.householdId,ctx.householdId)));
    if(!device)throw new HttpError(404,"Device not found.");
    const canManage=ctx.role.split(",").some(r=>r==="owner"||r==="admin");
    let detail:z.infer<typeof detailInput>={};
    if(process.env.DEVICE_DETAILS_FILE){const text=await readFile(/* turbopackIgnore: true */ process.env.DEVICE_DETAILS_FILE,"utf8").catch(()=>null);if(text)detail=detailInput.parse((JSON.parse(text) as Record<string,unknown>)[device.id]??{});}
    return Response.json({device,canManage,details:{firmware:detail.firmware??null,hardwareVersion:detail.hardwareVersion??null,capturedAt:detail.capturedAt??null,online:detail.online??null,nextFeedingTime:detail.nextFeedingTime??null,nextFeedingQuantity:detail.nextFeedingQuantity??null,portionUnit:detail.portionUnit??null,feedingPlans:detail.feedingPlans??[],scheduleSource:detail.scheduleSource??null,latestFeed:detail.latestFeed??null,...(canManage&&detail.ip&&isIP(detail.ip)?{ip:detail.ip}:{})}},{headers:{"Cache-Control":"private, no-store"}});
  }catch(e){return apiError(e);}
}
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    sameOrigin(request);const ctx=await household(request.headers);requireAdmin(ctx.role);const id=(await params).id;
    const [device]=await db.select().from(devices).where(and(eq(devices.id,id),eq(devices.householdId,ctx.householdId)));
    if(!device)throw new HttpError(404,"Device not found.");
    const data=z.object({name:z.string().trim().min(1).max(80),location:z.string().trim().max(120)}).strict().parse(await request.json());
    await db.update(devices).set(data).where(and(eq(devices.id,id),eq(devices.householdId,ctx.householdId)));
    return Response.json({saved:true});
  }catch(e){return apiError(e);}
}
