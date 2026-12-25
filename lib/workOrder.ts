import type { Farm, FarmLink, WorkOrder } from "@/types/farm";

/**
 * Phiếu giao việc là file GIAO_VIEC.md. Mỗi mục "## <tên farm>" là phiếu của một farm.
 * parse và serialize đi thành cặp: đọc rồi ghi lại phải ra đúng nội dung cũ.
 */

export const EMPTY_ORDER: WorkOrder = { goal: "", criteria: "", tasks: [] };

const BLANK = "(chưa ghi)";
const readField = (raw: string) => (raw.trim() === BLANK ? "" : raw.trim());

export interface ParsedOrders {
  /** Phần mở đầu, trước mục "## " đầu tiên. */
  preamble: string;
  byName: Record<string, WorkOrder>;
}

export function parseWorkOrders(markdown: string): ParsedOrders {
  const [preamble, ...sections] = markdown.replace(/\r\n/g, "\n").split(/^## /m);
  const byName: Record<string, WorkOrder> = {};
  for (const section of sections) {
    const [heading, ...lines] = section.split("\n");
    const order: WorkOrder = { goal: "", criteria: "", tasks: [] };
    for (const line of lines) {
      const task = line.match(/^\s*[-*] \[([ xX])\] (.+)$/);
      if (task) {
        order.tasks.push({ done: task[1] !== " ", text: task[2].trim() });
        continue;
      }
      const field = line.match(/^- \*\*(Mục tiêu|Tiêu chí xong):\*\*\s*(.*)$/);
      if (field?.[1] === "Mục tiêu") order.goal = readField(field[2]);
      if (field?.[1] === "Tiêu chí xong") order.criteria = readField(field[2]);
    }
    byName[heading.trim()] = order;
  }
  return { preamble: preamble.trim(), byName };
}

export function serializeOrder(
  farm: Farm,
  order: WorkOrder,
  farms: Farm[],
  links: FarmLink[],
): string {
  const names = (ids: string[]) =>
    ids.map((id) => farms.find((f) => f.id === id)?.name ?? id).join(", ");
  const from = names(links.filter((l) => l.to === farm.id).map((l) => l.from));
  const to = names(links.filter((l) => l.from === farm.id).map((l) => l.to));
  const tasks = order.tasks.map((t) => `- [${t.done ? "x" : " "}] ${t.text}`);

  return [
    `## ${farm.name}`,
    "",
    `- **Vai trò:** ${farm.role}`,
    `- **Input:** ${farm.input}${from && ` (nhận từ: ${from})`}`,
    `- **Output:** ${farm.output}${to && ` (giao cho: ${to})`}`,
    `- **Mục tiêu:** ${order.goal || BLANK}`,
    `- **Tiêu chí xong:** ${order.criteria || BLANK}`,
    "",
    "### Việc cần làm",
    "",
    ...(tasks.length ? tasks : ["(chưa có việc)"]),
  ].join("\n");
}

export function serializeAll(
  preamble: string,
  farms: Farm[],
  links: FarmLink[],
  orders: Record<string, WorkOrder>,
): string {
  const sections = farms.map((f) => serializeOrder(f, orders[f.id] ?? EMPTY_ORDER, farms, links));
  return [preamble, ...sections].join("\n\n") + "\n";
}
