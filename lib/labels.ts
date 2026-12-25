interface Box {
  order: number;
  x: number;
  y: number;
  w: number;
  h: number;
  lift: number;
}

const GAP = 6;

/**
 * Giữ cho các nhãn nổi không đè lên nhau ở mọi góc nhìn.
 * Mỗi khung hình, nhãn có thứ tự lớn được đẩy lên trên các nhãn có thứ tự nhỏ mà nó chạm phải.
 */
class LabelLayout {
  private boxes = new Map<string, Box>();

  place(id: string, order: number, x: number, y: number, w: number, h: number): [number, number] {
    const others = [...this.boxes.entries()]
      .filter(([key, box]) => key !== id && box.order < order)
      .map(([, box]) => box)
      // Xét từ dưới lên, để mỗi lần đẩy lên chỉ có thể chạm nhãn phía trên.
      .sort((a, b) => b.y - a.y);

    let target = y;
    for (const box of others) {
      const touchX = Math.abs(box.x - x) < (box.w + w) / 2 + GAP;
      const touchY = Math.abs(box.y - target) < (box.h + h) / 2 + GAP;
      if (touchX && touchY) target = box.y - (box.h + h) / 2 - GAP;
    }

    // Trượt dần tới chỗ mới thay vì nhảy.
    const previous = this.boxes.get(id)?.lift ?? 0;
    const lift = previous + (y - target - previous) * 0.2;
    this.boxes.set(id, { order, x, y: y - lift, w, h, lift });
    return [x, y - lift];
  }

  remove(id: string) {
    this.boxes.delete(id);
  }
}

export const labelLayout = new LabelLayout();
