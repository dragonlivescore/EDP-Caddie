import type {
  CaddieProfileReportData,
  ExecutiveReportData,
} from "@/lib/talent/interface";
import { formatCompetencyGroupShortCode } from "@/lib/assessments/scoring";
import { NINE_BOX_DEFINITIONS } from "@/lib/talent/constants";

function toAsciiPlain(input: string): string {
  return input
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, " ");
}

function toPdfSafeAscii(input: string): string {
  return toAsciiPlain(input)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapText(text: string, maxLen = 86): string[] {
  const clean = toAsciiPlain(text).trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxLen) {
      cur = `${cur} ${w}`;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export interface PdfSection {
  heading: string;
  lines: string[];
}

export function renderSimplePdfBuffer(
  title: string,
  subtitle: string,
  sections: PdfSection[]
): Buffer {
  const allLines: Array<{ text: string; size: number; bold?: boolean }> = [
    { text: title, size: 15, bold: true },
    { text: subtitle, size: 10 },
    { text: "------------------------------------------------------------------------------------", size: 9 },
  ];

  for (const sec of sections) {
    allLines.push({ text: "", size: 8 });
    allLines.push({ text: sec.heading, size: 11, bold: true });
    for (const rawLine of sec.lines) {
      for (const wrapped of wrapText(rawLine, 88)) {
        allLines.push({ text: wrapped, size: 9.5 });
      }
    }
  }

  // Paginate onto A4 pages (595 x 842 pt)
  const pages: Array<typeof allLines> = [];
  let curPage: typeof allLines = [];
  let y = 795;

  for (const item of allLines) {
    const step = item.size + 4.5;
    if (y - step < 48 && curPage.length > 0) {
      pages.push(curPage);
      curPage = [];
      y = 795;
    }
    curPage.push(item);
    y -= step;
  }
  if (curPage.length > 0) {
    pages.push(curPage);
  }

  // Object numbering:
  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold
  // For each page i: (5 + i*2) Page, (6 + i*2) Content stream
  const objects: string[] = [];
  const pageRefs: string[] = [];

  for (let i = 0; i < pages.length; i += 1) {
    const pageObjNum = 5 + i * 2;
    const contentObjNum = 6 + i * 2;
    pageRefs.push(`${pageObjNum} 0 R`);

    let stream = "BT\n";
    let curY = 795;
    for (const line of pages[i]) {
      const font = line.bold ? "F2" : "F1";
      stream += `/${font} ${line.size} Tf\n1 0 0 1 42 ${curY.toFixed(1)} Tm\n(${toPdfSafeAscii(line.text)}) Tj\n`;
      curY -= line.size + 4.5;
    }
    stream += "ET\n";

    objects[pageObjNum] = `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`;
    objects[contentObjNum] = `${contentObjNum} 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}endstream\nendobj\n`;
  }

  objects[1] = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pages.length} >>\nendobj\n`;
  objects[3] =
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n";
  objects[4] =
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n";

  const parts: string[] = ["%PDF-1.4\n"];
  const offsets: number[] = [0];
  let byteOffset = Buffer.byteLength(parts[0], "utf8");

  for (let idx = 1; idx < objects.length; idx += 1) {
    offsets[idx] = byteOffset;
    parts.push(objects[idx]);
    byteOffset += Buffer.byteLength(objects[idx], "utf8");
  }

  const xrefOffset = byteOffset;
  let xref = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let idx = 1; idx < objects.length; idx += 1) {
    xref += `${String(offsets[idx]).padStart(10, "0")} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  parts.push(xref, trailer);
  return Buffer.from(parts.join(""), "utf8");
}

export function buildCaddieProfilePdfBuffer(
  data: CaddieProfileReportData
): Buffer {
  const emp = data.employee;
  const cdBadge = emp.cdCode ? `[CD ${emp.cdCode}] ` : "";
  const title = `EDP CADDIE - HO SO NANG LUC ${cdBadge}${emp.fullName}`;
  const subtitle = `Vi tri: ${emp.positionName} | To: ${emp.teamName ?? "-"} | Hang: ${emp.caddieGrade ?? "-"} | Ngay in: ${new Date().toISOString().slice(0, 10)}`;

  const deltaLabel =
    data.careerPath.deltaView.delta !== null
      ? `${data.careerPath.deltaView.delta >= 0 ? "+" : ""}${data.careerPath.deltaView.delta.toFixed(2)}`
      : "N/A";

  const sections: PdfSection[] = [
    {
      heading: "1. KET QUA DANH GIA & CHI SO CHINH",
      lines: [
        `Ky danh gia gan nhat: ${data.latestCycleName ?? "Chua co"}`,
        `Diem tong EDP: ${data.latestFinalScore !== null ? `${data.latestFinalScore.toFixed(2)}/5.00` : "An/Chua co"} | Delta 2 ky: ${deltaLabel}`,
        `So sao cong bo: ${emp.publicSkillStars ?? "-"} / 5.0 | Tham nien: ${data.careerPath.tenureMonths} thang`,
      ],
    },
    {
      heading: "2. DIEM THEO NHOM NANG LUC",
      lines:
        data.groupScores.length > 0
          ? data.groupScores.map(
              (g) =>
                `- ${formatCompetencyGroupShortCode(g.groupCode)} (${g.groupName}, ${g.weightPercent}%): Quan ly=${g.managerScore ?? "-"} | Tu cham=${g.selfScore ?? "-"} | Trainer=${g.trainerScore ?? "-"}`
            )
          : ["- Chua co du lieu chi tiet nhom nang lực hoac bi han che quyen xem."],
    },
    {
      heading: "3. VAN HANH (PHAT - XIN NGHI - XIN DOI CA)",
      lines: data.opsStats
        ? [
            `Phat thang/ky: ${data.opsStats.totals.penaltyCount} lan (${data.opsStats.totals.totalPenaltyDays} ngay) | Phat 6 thang: ${data.careerPath.penaltyDaysLast6Months} ngay`,
            `Xin nghi: ${data.opsStats.totals.leaveCount} lan | Xin doi ca: ${data.opsStats.totals.shiftSwapCount} lan | Ho tro doi ca: ${data.opsStats.totals.swapSupportCount} lan`,
          ]
        : ["- Khong co quyen xem du lieu Ops."],
    },
    {
      heading: "4. KE HOACH PHAT TRIEN CA NHAN (IDP) & CAREER PATH",
      lines: [
        `Lo trinh chuan (Tran Caddie Master): ${data.careerPath.steps.map((s) => (s.isCurrent ? `[${s.label}]` : s.label)).join(" -> ")}`,
        ...data.idpGoals
          .slice(0, 5)
          .map(
            (g) =>
              `- [${g.status.toUpperCase()} ${g.progressPercent}%] ${g.title} (Han: ${g.dueDate})`
          ),
      ],
    },
  ];

  return renderSimplePdfBuffer(title, subtitle, sections);
}

export function buildExecutiveReportPdfBuffer(
  data: ExecutiveReportData
): Buffer {
  const title = "EDP CADDIE - BAO CAO DIEU HANH GOM / CADDIE MASTER";
  const subtitle = `Tong CD hoat dong: ${data.totalActiveCaddies} | Ngay xuat: ${data.generatedAt.slice(0, 10)} | Tran ke nhiem: Caddie Master`;

  const sections: PdfSection[] = [
    {
      heading: "1. TONG QUAN THEO TO (T1 - T4)",
      lines: data.teamBreakdown.map(
        (t) =>
          `- ${t.teamName} (${t.teamCode}): ${t.count} CD | Diem TB: ${t.avgScore !== null ? t.avgScore.toFixed(2) : "-"}`
      ),
    },
    {
      heading: "2. PHAN BO MA TRAN 9-BOX (PERFORMANCE x POTENTIAL)",
      lines: NINE_BOX_DEFINITIONS.map(
        (d) => `- [${d.code}] ${d.label}: ${data.boxCounts[d.code] ?? 0} nhan su`
      ),
    },
    {
      heading: "3. TOP HIEU SUAT & DANH SACH CAN THEO DOI",
      lines: [
        "Top hieu suat cao:",
        ...data.topPerformers.map(
          (c) =>
            `  + [CD ${c.cdCode ?? "-"}] ${c.fullName} (${c.teamCode ?? "-"}): Perf=${c.performanceScore ?? "-"} | Pot=${c.potentialScore} | O=${c.boxCode}`
        ),
        "Nhom can theo doi:",
        ...data.watchList.map(
          (c) =>
            `  - [CD ${c.cdCode ?? "-"}] ${c.fullName} (${c.teamCode ?? "-"}): Perf=${c.performanceScore ?? "-"} | Pot=${c.potentialScore} | O=${c.boxCode}`
        ),
      ],
    },
    {
      heading: "4. KE HOACH KE NHIEM (TRAN CADDIE MASTER - KHONG GOM GOM)",
      lines: [
        data.successionZeroAlerts.length > 0
          ? `CANH BAO VI TRI TRONG UNG VIEN: ${data.successionZeroAlerts.join(", ")}`
          : "Tat ca vi tri quan ly deu da co ung vien quy hoach.",
        ...data.successionSlots.map(
          (slot) =>
            `- ${slot.slotLabel}: ${slot.candidates.length} ung vien (Da duyet GOM: ${slot.approvedCount})`
        ),
      ],
    },
  ];

  return renderSimplePdfBuffer(title, subtitle, sections);
}
