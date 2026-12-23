import readExcelFile from "read-excel-file/web-worker";
import { decodeWorkbook } from "./workbook";
import { validateSchedule } from "./planTable";

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    const pages = await readExcelFile(await data.arrayBuffer()).catch(() => {
      throw Error("无法打开工作簿，请使用未加密的 .xlsx 练习表。");
    });
    const plan = decodeWorkbook(pages);
    validateSchedule(plan, plan.manual!);
    self.postMessage({ plan });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "无法读取这份练习表。" });
  }
};
