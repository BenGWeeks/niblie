// Local provisioning only. Never expose this helper through an HTTP route.
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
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
  await createHousehold(tx, userId, household);
}

export async function attachExistingOwner(
  tx: Transaction,
  email: string,
  household: string,
) {
  const input = details
    .pick({ email: true, household: true })
    .parse({ email, household });
  if (
    (await tx.select({ id: organization.id }).from(organization).limit(1))
      .length
  )
    throw Error("A household already exists.");
  const [existing] = await tx
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, input.email));
  if (!existing) throw Error("The specified account does not exist.");
  await createHousehold(tx, existing.id, input.household);
}

async function createHousehold(
  tx: Transaction,
  userId: string,
  household: string,
) {
  const organizationId = crypto.randomUUID();
  const now = new Date();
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
