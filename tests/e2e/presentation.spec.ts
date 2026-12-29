import { expect, test, type Page } from "@playwright/test";

// Exercise the actual editor and renderer without needing a database for
// presentation tests. Only the transport and document permissions are fixtures.
async function openDocument(page: Page, state?: string) {
  const viewer = {
    id: "guest",
    nickname: "小林",
    presenceColor: "#586b4c",
    avatarUrl: "/api/avatars/lin",
  };
  const workspace = { id: "space", name: "个人空间", type: "personal" };
  const permission = state ? "view" : "edit";
  const doc = {
    id: "story",
    title: "山行手记",
    viewer,
    workspace,
    access: { permission, canShare: false },
    fontFamily: "sans",
    isWide: false,
    contentVersion: 1,
    plainText: "",
    state: state ?? null,
  };
  await page.routeWebSocket(/:1234\//, () => {});
  await page.route("**/api/session", (route) =>
    route.fulfill({ json: { guest: viewer, workspaces: [workspace] } }),
  );
  await page.route("**/api/workspaces/space/tree", (route) =>
    route.fulfill({ json: { documents: [], folders: [] } }),
  );
  await page.route("**/api/documents/story", (route) =>
    route.fulfill({ json: doc }),
  );
  await page.route("**/api/realtime/token?*", (route) =>
    route.fulfill({ json: { token: "fixture" } }),
  );
  await page.route("**/api/shares/resolve", (route) =>
    route.fulfill({
      json: { documentId: doc.id, documentTitle: doc.title, permission },
    }),
  );
  await page.goto(state ? "/?share=fixture" : "/?document=story");
}

test("按文档生成分镜，编辑预览不改原文，手机只读分享可放映", async ({
  page,
  browser,
}) => {
  await openDocument(page);
  const editor = page.locator(".document-editor .tiptap");
  await expect(editor).toBeVisible();
  const saved = page.waitForRequest(
    (req) =>
      req.method() === "PUT" &&
      req.postDataJSON().plainText.includes("推开木屋的窗"),
  );
  await editor.click();
  await page.keyboard.insertText("坐上慢车");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("推开木屋的窗");
  await page.getByRole("button", { name: "演示与成片" }).click();
  const dialog = page.getByRole("dialog", { name: "文档演示" });
  await expect(dialog.getByLabel("正文节选")).toHaveValue("坐上慢车");
  await dialog.getByRole("button", { name: "下一幕" }).click();
  await expect(dialog.getByLabel("正文节选")).toHaveValue("推开木屋的窗");
  await dialog.getByLabel("正文节选").fill("只改分镜");
  await expect(dialog.getByRole("img")).toHaveAccessibleName(/只改分镜/);
  await dialog.getByRole("button", { name: "3D 立体书" }).click();
  const canvas = dialog.locator("canvas");
  const frame = () =>
    canvas.evaluate(
      (node: HTMLCanvasElement) => node.toDataURL("image/jpeg", 0.6).length,
    );
  const flat = await frame();
  await canvas.dragTo(canvas, {
    sourcePosition: { x: 80, y: 50 },
    targetPosition: { x: 185, y: 55 },
  });
  await expect.poll(frame).not.toBe(flat);
  await dialog.getByRole("button", { name: "背景配乐" }).click();
  await expect(
    dialog.getByRole("button", { name: "背景配乐" }),
  ).toHaveAttribute("aria-pressed", "false");
  await dialog.getByRole("button", { name: /竖屏/ }).click();
  await expect(dialog.locator("canvas")).toHaveAttribute("height", "1600");
  await dialog.getByRole("button", { name: "放大演示" }).click();
  await page.keyboard.press("ArrowLeft");
  await expect(dialog.getByRole("img")).toHaveAccessibleName(/坐上慢车/);
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("button", { name: "放大演示" })).toBeVisible();
  await dialog.getByRole("button", { name: "关闭演示" }).click();
  await expect(editor).toContainText("推开木屋的窗");
  await expect(editor).not.toContainText("只改分镜");

  const reader = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  await openDocument(reader, (await saved).postDataJSON().state);
  await expect(reader.locator(".tiptap")).toContainText("坐上慢车");
  await reader.getByRole("button", { name: "演示与成片" }).click();
  const preview = reader.getByRole("dialog", { name: "文档演示" });
  await expect(preview.getByRole("textbox")).toHaveCount(0);
  await expect(preview.getByRole("button", { name: /导出/ })).toHaveCount(0);
  await preview.getByRole("button", { name: "播放演示" }).click();
  await expect
    .poll(() =>
      preview
        .getByRole("slider")
        .evaluate((el) => Number((el as HTMLInputElement).value)),
    )
    .toBeGreaterThan(0);
  await preview.getByRole("button", { name: "暂停演示" }).click();
  expect(await preview.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await reader.close();
});

test("取消后可重新导出竖屏短片，下载前可播放至结尾", async ({ page }) => {
  await openDocument(page);
  const editor = page.locator(".document-editor .tiptap");
  await editor.click();
  await page.keyboard.insertText("慢车穿过松林");
  await page.getByRole("button", { name: "演示与成片" }).click();
  await page.getByRole("button", { name: /竖屏/ }).click();
  await page.getByRole("button", { name: "背景配乐" }).click();
  const generate = page.getByRole("button", { name: "导出视频" });
  await generate.click();
  await page.getByRole("button", { name: "取消导出" }).click();
  await generate.click();
  const video = page.getByLabel("导出视频预览");
  await expect(video).toBeVisible({ timeout: 60000 });
  await expect
    .poll(() =>
      video.evaluate((v: HTMLVideoElement) => [
        v.videoWidth,
        v.videoHeight,
        Math.round(v.duration),
      ]),
    )
    .toEqual([900, 1600, 5]);
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 4.5;
  });
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: /下载 (MP4|WEBM)/ }).click();
  expect((await download).suggestedFilename()).toMatch(
    /^山行手记\.(mp4|webm)$/,
  );
});

test("变更时长、顺序和模板后保存本机草稿，重新打开可取回", async ({ page }) => {
  await openDocument(page);
  await page.locator(".tiptap").click();
  await page.keyboard.insertText("早晨");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("傍晚");
  const show = page.getByRole("button", { name: "演示与成片" });
  await show.click();
  await page.getByLabel("本幕时长").selectOption("8");
  await page.getByLabel("全片转场").selectOption("fade");
  await page.getByLabel("全片字幕").selectOption("highlight");
  await page.getByRole("button", { name: "全文提词器" }).click();
  const prompt = page.getByRole("dialog", { name: "提词器" });
  await expect(prompt).toContainText("傍晚");
  await prompt.getByRole("button", { name: "镜像" }).click();
  await prompt.getByRole("button", { name: "开始滚动" }).click();
  await expect(prompt.getByRole("button", { name: "暂停滚动" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "后移一幕" }).click();
  await expect(page.getByLabel("正文节选")).toHaveValue("早晨");
  await expect(page.getByRole("slider")).toHaveAttribute("max", "13");
  await page.getByRole("button", { name: "3D 立体书" }).click();
  await page.getByRole("button", { name: "保存草稿" }).click();
  await expect(page.getByText("已保存到此浏览器")).toBeVisible();
  await page.getByRole("button", { name: "关闭演示" }).click();
  await show.click();
  await expect(page.getByLabel("正文节选")).toHaveValue("早晨");
  await page.getByRole("button", { name: "载入草稿" }).click();
  await expect(page.getByLabel("正文节选")).toHaveValue("傍晚");
  await expect(page.getByRole("button", { name: "3D 立体书" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByLabel("全片转场")).toHaveValue("fade");
  await expect(page.getByLabel("全片字幕")).toHaveValue("highlight");
  await page.getByRole("button", { name: "下一幕" }).click();
  await expect(page.getByLabel("本幕时长")).toHaveValue("8");
});

test("载入草稿前可以取消覆盖，确认后才恢复", async ({ page }) => {
  await openDocument(page);
  await page.locator(".tiptap").click();
  await page.keyboard.insertText("出发");
  await page.getByRole("button", { name: "演示与成片" }).click();
  const title = page.getByLabel("第 1 幕标题");
  await title.fill("草稿 A");
  await page.getByRole("button", { name: "保存草稿" }).click();
  await expect(page.getByText("已保存到此浏览器")).toBeVisible();
  await title.fill("修改 B");
  const load = page.getByRole("button", { name: "载入草稿" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await load.click();
  await expect(page.getByText(/已取消载入/)).toBeVisible();
  await expect(title).toHaveValue("修改 B");
  await title.fill("修改 C");
  page.once("dialog", (dialog) => dialog.accept());
  await load.click();
  await expect(title).toHaveValue("草稿 A");
});

test("按城市生成旅行路线，可独立指定站点和转动展厅", async ({ page }) => {
  await openDocument(page);
  await page.locator(".tiptap").click();
  await page.keyboard.insertText("杭州");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("南京");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("演示与成片").click();
  await button("旅行地球").click();
  const city = page.getByLabel("本幕地点");
  await expect(city.locator("option:checked")).toContainText("杭州");
  await button("下一幕").click();
  await expect(city.locator("option:checked")).toContainText("南京");
  await city.selectOption("东京");
  await button("3D 展厅").click();
  const canvas = page.locator("dialog canvas");
  const preview = () =>
    canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL("image/jpeg", 0.3));
  const before = await preview();
  await canvas.hover();
  await page.mouse.down();
  await page.mouse.move(200, 300, { steps: 5 });
  await page.mouse.up();
  await expect(button("恢复视角")).toBeVisible();
  expect((await preview()) === before).toBe(false);
  await button("旅行地球").click();
  await expect(city).toHaveValue("东京");
});

test("按标题沉浸阅读，分支选择后可返回，不更改原文", async ({ page }) => {
  await openDocument(page);
  const editor = page.locator(".tiptap");
  await editor.click();
  for (const [title, copy] of [
    ["出发", "【去森林】→ 森林"],
    ["海边", "白色浪花"],
    ["森林", "松鼠钻进树洞"],
  ]) {
    await page.keyboard.press("Control+Alt+2");
    await page.keyboard.insertText(title);
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(copy);
    await page.keyboard.press("Enter");
  }
  await page.getByRole("button", { name: "沉浸阅读" }).click();
  const reader = page.getByRole("dialog", { name: "沉浸阅读" });
  await reader.getByRole("button", { name: "去森林" }).click();
  await expect(reader).toContainText("松鼠钻进树洞");
  await reader.getByRole("button", { name: "返回上次选择" }).click();
  await reader.getByRole("button", { name: "下一章" }).click();
  await expect(reader).toContainText("白色浪花");
  await page.keyboard.press("Escape");
  await expect(reader).toHaveCount(0);
  await expect(editor).toContainText("【去森林】→ 森林");
});

test("手机切到最后一幕时，时间轴同步滚入视野", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDocument(page);
  await page.locator(".tiptap").click();
  for (let i = 0; i < 12; i++) {
    if (i) await page.keyboard.press("Enter");
    await page.keyboard.insertText("第" + (i + 1) + "站");
  }
  await page.getByRole("button", { name: "演示与成片" }).click();
  const track = page.getByRole("group", { name: "分镜时间轴" });
  const last = track.getByRole("button").last();
  await expect(track.getByRole("button")).toHaveCount(12);
  const next = page.getByRole("button", { name: "下一幕", exact: true });
  for (let i = 1; i < 12; i++) await next.click();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(last).toBeInViewport({ ratio: 0.95 });
  await expect(
    page.getByLabel("本幕时长").locator("option").last(),
  ).toHaveAttribute("value", "5");
  await expect(page.getByLabel("正文节选")).toHaveValue("第12站");
});
