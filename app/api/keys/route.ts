import { PROVIDER_IDS, ROLE_IDS } from "@/lib/providers";
import { badRequest, forbidden, isLocal, oneOf, SetupError } from "@/lib/server/guard";
import {
  addKey,
  cleanKey,
  cleanModel,
  readKeys,
  removeKey,
  toProfile,
  updateKey,
} from "@/lib/server/keyStore";
import { testKey } from "@/lib/server/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Chỉ trả key đã che. Key thật không bao giờ có trong câu trả lời nào của route này. */
export async function GET(request: Request) {
  if (!isLocal(request)) return forbidden();
  try {
    return Response.json({ keys: (await readKeys()).map(toProfile) });
  } catch (error) {
    return badRequest(error);
  }
}

/** `{ action: "test", id }` để kiểm tra key đã lưu, còn lại là thêm key mới. */
export async function POST(request: Request) {
  if (!isLocal(request)) return forbidden();
  try {
    const body = await request.json();
    if (body.action === "test") {
      const key = (await readKeys()).find((k) => k.id === body.id);
      if (!key) throw new SetupError("Key này không còn trong kho.");
      return Response.json(await testKey(key));
    }
    const added = await addKey({
      provider: oneOf(body.provider, PROVIDER_IDS),
      role: oneOf(body.role, ROLE_IDS),
      model: cleanModel(body.model),
      apiKey: cleanKey(body.apiKey),
    });
    return Response.json({ key: toProfile(added) });
  } catch (error) {
    return badRequest(error);
  }
}

export async function PATCH(request: Request) {
  if (!isLocal(request)) return forbidden();
  try {
    const body = await request.json();
    const updated = await updateKey(String(body.id), {
      ...(body.role !== undefined && { role: oneOf(body.role, ROLE_IDS) }),
      ...(body.model !== undefined && { model: cleanModel(body.model) }),
    });
    return Response.json({ key: toProfile(updated) });
  } catch (error) {
    return badRequest(error);
  }
}

export async function DELETE(request: Request) {
  if (!isLocal(request)) return forbidden();
  try {
    await removeKey(new URL(request.url).searchParams.get("id") ?? "");
    return Response.json({ ok: true });
  } catch (error) {
    return badRequest(error);
  }
}
