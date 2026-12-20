// Local provisioning only. Never expose this helper through an HTTP route.
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { user, account, member, organization } from "../src/lib/schema";
import type { db } from "../src/lib/db";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const details = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  household: z.string().trim().min(1).max(100),
  password: z.string().min(12).max(128),
});

export async function insertOwner(
  tx: Transaction,
  input: z.input<typeof details>,
) {
  const { name, email, household, password } = details.parse(input);
  const userId = crypto.randomUUID();
  const organizationId = crypto.randomUUID();
  const now = new Date();
  const credential = await hashPassword(password);
  await tx.insert(user).values({
    id: userId,
    name,
    email,
    createdAt: now,
    updatedAt: now,
  });
  await tx.insert(account).values({
    id: crypto.randomUUID(),
    accountId: userId,
    userId,
    providerId: "credential",
    password: credential,
    createdAt: now,
    updatedAt: now,
  });
  await tx.insert(organization).values({
    id: organizationId,
    name: household,
    slug: "home-" + organizationId,
    createdAt: now,
  });
  await tx.insert(member).values({
    id: crypto.randomUUID(),
    userId,
    organizationId,
    role: "owner",
    createdAt: now,
  });
}
