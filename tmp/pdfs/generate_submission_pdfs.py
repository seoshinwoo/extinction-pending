from __future__ import annotations

import os
from pathlib import Path
from typing import Callable, Iterable

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Flowable,
    Image,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.lib.utils import ImageReader


ROOT = Path(__file__).resolve().parents[2]
OUTPUT_DIR = ROOT / "output" / "pdf"
HERO_IMAGE = ROOT / "public" / "images" / "extinction-pending-landscape.png"

PLAY_URL = os.environ.get("PLAY_URL", "[배포 후 GitHub Pages URL 삽입]")
VIDEO_URL = os.environ.get("VIDEO_URL", "[YouTube 업로드 후 URL 삽입]")
SOURCE_URL = "https://github.com/seoshinwoo/extinction-pending"
SNAPSHOT = "2026.08.10 / Git HEAD 56ba17a + 제출 준비 중 작업 트리"

PAGE_W, PAGE_H = A4

INK = colors.HexColor("#172027")
INK_2 = colors.HexColor("#31404A")
MUTED = colors.HexColor("#68747C")
PAPER = colors.HexColor("#F6F3EA")
PAPER_2 = colors.HexColor("#ECE8DD")
WHITE = colors.white
ORANGE = colors.HexColor("#F0642A")
ORANGE_DARK = colors.HexColor("#A43D1E")
ORANGE_PALE = colors.HexColor("#FCE4D5")
GREEN = colors.HexColor("#3D6750")
GREEN_PALE = colors.HexColor("#DCE9DE")
BLUE = colors.HexColor("#345F73")
BLUE_PALE = colors.HexColor("#DCEAF0")
YELLOW = colors.HexColor("#D99A27")
YELLOW_PALE = colors.HexColor("#FFF0C8")
RED_PALE = colors.HexColor("#F7D8D2")
LINE = colors.HexColor("#D8D3C8")

FONT_TTC = Path(
    "/System/Library/AssetsV2/com_apple_MobileAsset_Font8/"
    "7a0b5c0f3c1d41c4c52a33343496c9c65ad52c50.asset/"
    "AssetData/NanumGothic.ttc"
)


def register_fonts() -> None:
    pdfmetrics.registerFont(TTFont("NanumGothic", str(FONT_TTC), subfontIndex=0))
    pdfmetrics.registerFont(TTFont("NanumGothic-Bold", str(FONT_TTC), subfontIndex=1))
    pdfmetrics.registerFont(TTFont("NanumGothic-ExtraBold", str(FONT_TTC), subfontIndex=2))
    pdfmetrics.registerFontFamily(
        "NanumGothic",
        normal="NanumGothic",
        bold="NanumGothic-Bold",
        italic="NanumGothic",
        boldItalic="NanumGothic-Bold",
    )


register_fonts()

STYLES = getSampleStyleSheet()


def style(
    name: str,
    *,
    size: float,
    leading: float,
    color=INK,
    font: str = "NanumGothic",
    space_before: float = 0,
    space_after: float = 0,
    alignment: int = TA_LEFT,
    **kwargs,
) -> ParagraphStyle:
    return ParagraphStyle(
        name,
        parent=STYLES["BodyText"],
        fontName=font,
        fontSize=size,
        leading=leading,
        textColor=color,
        spaceBefore=space_before,
        spaceAfter=space_after,
        alignment=alignment,
        wordWrap="CJK",
        splitLongWords=True,
        **kwargs,
    )


S = {
    "eyebrow": style(
        "Eyebrow",
        size=7.8,
        leading=10,
        color=ORANGE_DARK,
        font="NanumGothic-Bold",
        space_after=3,
        tracking=0.8,
    ),
    "h1": style(
        "H1",
        size=20,
        leading=25,
        color=INK,
        font="NanumGothic-ExtraBold",
        space_after=8,
    ),
    "h2": style(
        "H2",
        size=12.2,
        leading=16,
        color=INK,
        font="NanumGothic-Bold",
        space_before=7,
        space_after=5,
    ),
    "h3": style(
        "H3",
        size=9.5,
        leading=13,
        color=INK,
        font="NanumGothic-Bold",
        space_after=3,
    ),
    "body": style("Body", size=8.8, leading=13.1, color=INK_2, space_after=4),
    "body_small": style("BodySmall", size=7.6, leading=10.8, color=INK_2),
    "caption": style("Caption", size=6.8, leading=9.5, color=MUTED),
    "table": style("Table", size=7.2, leading=10.2, color=INK_2),
    "table_head": style(
        "TableHead",
        size=7.2,
        leading=9.5,
        color=WHITE,
        font="NanumGothic-Bold",
        alignment=TA_CENTER,
    ),
    "callout": style("Callout", size=8.2, leading=12.2, color=INK_2),
    "mono": style(
        "Mono",
        size=7.7,
        leading=11.4,
        color=colors.HexColor("#E9EEF1"),
        font="Courier",
        leftIndent=0,
    ),
    "prompt": style("Prompt", size=7.5, leading=11.0, color=INK_2),
    "link": style("Link", size=8.0, leading=11.5, color=BLUE),
}


def P(text: str, key: str = "body") -> Paragraph:
    return Paragraph(text, S[key])


def section(number: str, title: str, intro: str | None = None) -> list[Flowable]:
    items: list[Flowable] = [P(f"SECTION {number}", "eyebrow"), P(title, "h1")]
    if intro:
        items.append(P(intro, "body"))
    items.append(Spacer(1, 3 * mm))
    return items


def link_text(value: str, label: str | None = None) -> str:
    if value.startswith("http://") or value.startswith("https://"):
        shown = label or value
        return f'<link href="{value}" color="#345F73"><u>{shown}</u></link>'
    return f'<font color="#A43D1E"><b>{value}</b></font>'


def callout(
    title: str,
    body: str,
    *,
    background=ORANGE_PALE,
    accent=ORANGE,
    width: float | None = None,
) -> Table:
    width = width or (PAGE_W - 36 * mm)
    content = P(f"<b>{title}</b><br/>{body}", "callout")
    table = Table([["", content]], colWidths=[2.5 * mm, width - 2.5 * mm], hAlign="LEFT")
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), background),
                ("BACKGROUND", (0, 0), (0, -1), accent),
                ("BOX", (0, 0), (-1, -1), 0.4, colors.Color(accent.red, accent.green, accent.blue, alpha=0.25)),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (1, 0), (1, -1), 4 * mm),
                ("RIGHTPADDING", (1, 0), (1, -1), 4 * mm),
                ("TOPPADDING", (0, 0), (-1, -1), 3.3 * mm),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3.3 * mm),
            ]
        )
    )
    return table


def data_table(
    rows: list[list[str | Paragraph]],
    widths: list[float],
    *,
    header: bool = True,
    font_key: str = "table",
    row_backgrounds: tuple = (WHITE, PAPER_2),
    padding: float = 2.3 * mm,
) -> Table:
    rendered: list[list[Paragraph]] = []
    for r_index, row in enumerate(rows):
        rendered.append(
            [
                cell
                if isinstance(cell, Paragraph)
                else P(cell, "table_head" if header and r_index == 0 else font_key)
                for cell in row
            ]
        )
    table = Table(rendered, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT")
    commands = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), padding),
        ("RIGHTPADDING", (0, 0), (-1, -1), padding),
        ("TOPPADDING", (0, 0), (-1, -1), padding),
        ("BOTTOMPADDING", (0, 0), (-1, -1), padding),
        ("GRID", (0, 0), (-1, -1), 0.35, LINE),
    ]
    start = 1 if header else 0
    if header:
        commands.append(("BACKGROUND", (0, 0), (-1, 0), INK))
    for idx in range(start, len(rows)):
        commands.append(("BACKGROUND", (0, idx), (-1, idx), row_backgrounds[(idx - start) % len(row_backgrounds)]))
    table.setStyle(TableStyle(commands))
    return table


def two_column_cards(cards: list[tuple[str, str, colors.Color]]) -> Table:
    cells: list[Table] = []
    for title, body, accent in cards:
        inner = Table(
            [[P(title, "h3")], [P(body, "body_small")]],
            colWidths=[(PAGE_W - 42 * mm) / 2],
        )
        inner.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), WHITE),
                    ("LINEABOVE", (0, 0), (-1, 0), 2.2, accent),
                    ("BOX", (0, 0), (-1, -1), 0.4, LINE),
                    ("LEFTPADDING", (0, 0), (-1, -1), 3 * mm),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 3 * mm),
                    ("TOPPADDING", (0, 0), (-1, -1), 3 * mm),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3 * mm),
                ]
            )
        )
        cells.append(inner)
    rows = [[cells[i], cells[i + 1]] for i in range(0, len(cells), 2)]
    table = Table(rows, colWidths=[(PAGE_W - 39 * mm) / 2] * 2, hAlign="LEFT")
    table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3 * mm),
                ("INNERGRID", (0, 0), (-1, -1), 3 * mm, PAPER),
            ]
        )
    )
    return table


def draw_image_cover(canvas, image_path: Path, x: float, y: float, w: float, h: float) -> None:
    image = ImageReader(str(image_path))
    iw, ih = image.getSize()
    scale = max(w / iw, h / ih)
    dw, dh = iw * scale, ih * scale
    dx = x + (w - dw) / 2
    dy = y + (h - dh) / 2
    canvas.saveState()
    clip = canvas.beginPath()
    clip.rect(x, y, w, h)
    canvas.clipPath(clip, stroke=0, fill=0)
    canvas.drawImage(image, dx, dy, width=dw, height=dh, mask="auto")
    canvas.restoreState()


def draw_cover(
    canvas,
    doc,
    *,
    doc_type: str,
    title: str,
    subtitle: str,
    badge: str,
    total_pages: int,
) -> None:
    canvas.saveState()
    canvas.setFillColor(INK)
    canvas.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)
    image_height = 151 * mm
    draw_image_cover(canvas, HERO_IMAGE, 0, PAGE_H - image_height, PAGE_W, image_height)
    canvas.setFillColor(ORANGE)
    canvas.rect(18 * mm, 125 * mm, 22 * mm, 1.6 * mm, stroke=0, fill=1)
    canvas.setFont("NanumGothic-Bold", 8.3)
    canvas.setFillColor(colors.HexColor("#FFC3A4"))
    canvas.drawString(18 * mm, 116 * mm, badge)
    canvas.setFont("NanumGothic-ExtraBold", 25)
    canvas.setFillColor(WHITE)
    canvas.drawString(18 * mm, 99 * mm, title)
    canvas.setFont("NanumGothic-Bold", 13)
    canvas.setFillColor(colors.HexColor("#F7D6C6"))
    canvas.drawString(18 * mm, 87 * mm, doc_type)

    text = canvas.beginText(18 * mm, 71 * mm)
    text.setFont("NanumGothic", 9.2)
    text.setLeading(14)
    text.setFillColor(colors.HexColor("#DCE3E6"))
    for line in subtitle.split("\n"):
        text.textLine(line)
    canvas.drawText(text)

    canvas.setStrokeColor(colors.HexColor("#44525A"))
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 36 * mm, PAGE_W - 18 * mm, 36 * mm)
    canvas.setFont("NanumGothic", 7.3)
    canvas.setFillColor(colors.HexColor("#98A5AC"))
    canvas.drawString(18 * mm, 27 * mm, "NHN GAME AI CONTEST SUBMISSION")
    canvas.drawRightString(PAGE_W - 18 * mm, 27 * mm, "2026.08.10")
    canvas.setFont("NanumGothic", 6.5)
    canvas.drawRightString(PAGE_W - 18 * mm, 18 * mm, f"1 / {total_pages}")
    canvas.restoreState()


def later_page_callback(doc_label: str, total_pages: int) -> Callable:
    def draw(canvas, doc) -> None:
        canvas.saveState()
        canvas.setFillColor(PAPER)
        canvas.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)
        canvas.setFillColor(ORANGE)
        canvas.rect(0, PAGE_H - 4 * mm, PAGE_W, 4 * mm, stroke=0, fill=1)
        canvas.setFont("NanumGothic-Bold", 6.8)
        canvas.setFillColor(MUTED)
        canvas.drawString(18 * mm, PAGE_H - 13 * mm, "EXTINCTION PENDING")
        canvas.drawRightString(PAGE_W - 18 * mm, PAGE_H - 13 * mm, doc_label)
        canvas.setStrokeColor(LINE)
        canvas.setLineWidth(0.45)
        canvas.line(18 * mm, 13 * mm, PAGE_W - 18 * mm, 13 * mm)
        canvas.setFont("NanumGothic", 6.4)
        canvas.setFillColor(MUTED)
        canvas.drawString(18 * mm, 7.5 * mm, SNAPSHOT)
        canvas.drawRightString(PAGE_W - 18 * mm, 7.5 * mm, f"{doc.page} / {total_pages}")
        canvas.restoreState()

    return draw


def build_doc(
    path: Path,
    story: list[Flowable],
    *,
    doc_type: str,
    subtitle: str,
    badge: str,
    label: str,
    total_pages: int,
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(
        str(path),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=22 * mm,
        bottomMargin=18 * mm,
        title=f"Extinction Pending - {doc_type}",
        author="Extinction Pending",
        subject="NHN Game AI Contest submission",
        creator="OpenAI Codex + ReportLab",
    )
    cover_story: list[Flowable] = [Spacer(1, 0.1 * mm), PageBreak(), *story]
    doc.build(
        cover_story,
        onFirstPage=lambda c, d: draw_cover(
            c,
            d,
            doc_type=doc_type,
            title="EXTINCTION\nPENDING".replace("\n", " "),
            subtitle=subtitle,
            badge=badge,
            total_pages=total_pages,
        ),
        onLaterPages=later_page_callback(label, total_pages),
    )


def game_guide_story() -> list[Flowable]:
    story: list[Flowable] = []
    story += section(
        "01",
        "게임 개요",
        "대멸종이 시작된 선사시대. 플레이어는 마지막 탈출 기회를 찾아 재난 지대를 가로지르는 티라노사우루스가 된다.",
    )
    story.append(
        callout(
            "한 줄 소개",
            "운석비와 화산 분화, 매머드 무리를 돌파하고 외계인 수호자를 쓰러뜨려 탈출 UFO를 향하는 3D 생존 액션 게임.",
            background=ORANGE_PALE,
            accent=ORANGE,
        )
    )
    story.append(Spacer(1, 2 * mm))
    story.append(
        two_column_cards(
            [
                ("플랫폼", "웹 브라우저 / WebGL<br/>설치 없이 링크로 실행", BLUE),
                ("장르", "3인칭 3D 생존·탈출 액션<br/>싱글 플레이", ORANGE),
                ("플레이어", "T-Rex<br/>이동·질주·근접 공격", GREEN),
                ("핵심 목표", "남서쪽 시작점에서 북동쪽 UFO까지 생존 이동", YELLOW),
            ]
        )
    )
    story.append(P("게임 흐름", "h2"))
    loop_rows = [
        ["01", "탐색", "나침반·좌표·미니맵으로 북동쪽 경로를 잡는다."],
        ["02", "생존 이동", "기력을 관리하며 운석 낙하 지대와 화산 지형을 통과한다."],
        ["03", "전투 선택", "배회·돌진하는 매머드를 회피하거나 근접 공격으로 제압한다."],
        ["04", "최종 조우", "UFO 구역의 외계인 수호자가 예고 동작 뒤 대시·펀치를 반복한다."],
        ["05", "목표 달성", "외계인 수호자를 격파하고 UFO 앞에 도달한다."],
    ]
    story.append(data_table(loop_rows, [12 * mm, 25 * mm, 137 * mm], header=False, padding=2.1 * mm))
    story.append(Spacer(1, 3 * mm))
    story.append(P("월드 진행 경로", "h2"))
    route = Table(
        [[P("시작<br/><b>남서쪽</b>", "table"), P("→", "h2"), P("매머드 지대<br/><b>2 - 3 - 5마리</b>", "table"), P("→", "h2"), P("활화산<br/><b>용암·화산탄</b>", "table"), P("→", "h2"), P("UFO<br/><b>외계인 수호자</b>", "table")]],
        colWidths=[29 * mm, 8 * mm, 38 * mm, 8 * mm, 37 * mm, 8 * mm, 46 * mm],
        hAlign="LEFT",
    )
    route.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, 0), BLUE_PALE),
                ("BACKGROUND", (2, 0), (2, 0), GREEN_PALE),
                ("BACKGROUND", (4, 0), (4, 0), ORANGE_PALE),
                ("BACKGROUND", (6, 0), (6, 0), YELLOW_PALE),
                ("BOX", (0, 0), (-1, -1), 0.35, LINE),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("TOPPADDING", (0, 0), (-1, -1), 3 * mm),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3 * mm),
            ]
        )
    )
    story.append(route)
    story.append(Spacer(1, 3 * mm))
    story.append(P("구현 특징", "h2"))
    story.append(
        P(
            "20,000 단위의 절차적 지형, 150개 운석 시뮬레이션, 용암·재·화염·연기 파티클, 스켈레톤 기반 다중 구체 충돌, 애니메이션 타이밍에 맞춘 근접 판정, 거리 기반 시각 효과 최적화를 브라우저에서 실시간 처리한다.",
            "body",
        )
    )

    story.append(PageBreak())
    story += section("02", "플레이 방법", "키보드로 T-Rex를 조작하고 마우스로 카메라를 움직인다. 데스크톱 브라우저 플레이를 권장한다.")
    controls = [
        ["입력", "기능", "플레이 팁"],
        ["W / S", "전진 / 후진", "S는 뒤로 이동하며 방향은 유지된다."],
        ["A / D", "좌 / 우 회전", "진행 방향을 먼저 맞춘 뒤 전진한다."],
        ["Shift", "질주", "기력 100 기준 약 5초 사용, 약 5초에 완전 회복한다."],
        ["Space", "근접 공격", "공격 중 이동이 잠시 제한되므로 거리와 타이밍을 맞춘다."],
        ["마우스 드래그", "카메라 회전", "주변 위험과 다음 경로를 확인한다."],
        ["마우스 휠", "카메라 줌", "전투는 가깝게, 이동은 멀게 보면 편하다."],
        ["미니맵 클릭", "빠른 순간이동", "심사·테스트용 기능. 원하는 구간을 즉시 체험할 수 있다."],
    ]
    story.append(data_table(controls, [30 * mm, 40 * mm, 104 * mm]))
    story.append(Spacer(1, 2 * mm))
    story.append(P("화면 정보", "h2"))
    story.append(
        two_column_cards(
            [
                ("HP", "플레이어 체력. 매머드와 외계인의 근접 공격으로 감소한다.", ORANGE),
                ("STAMINA", "질주 시 감소하고 질주하지 않을 때 회복한다.", GREEN),
                ("나침반·좌표", "현재 방향과 X/Z 위치를 표시해 장거리 이동을 돕는다.", BLUE),
                ("미니맵", "플레이어·화산 위치를 표시하며 클릭 위치로 이동한다.", YELLOW),
            ]
        )
    )
    story.append(P("목표·종료·재시작", "h2"))
    story.append(
        callout(
            "목표 달성 기준",
            "UFO 앞 외계인 수호자 격파를 현재 프로토타입의 플레이 목표 달성 지점으로 삼는다. 목표 달성 뒤에도 자동 종료 없이 자유 탐험이 계속된다.",
            background=GREEN_PALE,
            accent=GREEN,
        )
    )
    story.append(Spacer(1, 2.5 * mm))
    story.append(
        callout(
            "종료·재도전",
            "별도 결과 화면과 자동 게임오버 전환은 현재 빌드에 없다. 플레이 종료는 브라우저 탭을 닫고, 처음부터 재도전하려면 페이지를 새로고침한다.",
            background=YELLOW_PALE,
            accent=YELLOW,
        )
    )
    story.append(Spacer(1, 2 * mm))
    story.append(P("30 - 60초 영상 촬영 추천 동선", "h2"))
    demo_rows = [
        ["0 - 8초", "기본 이동·카메라·질주와 HUD를 보여준다."],
        ["8 - 23초", "미니맵으로 매머드 지대로 이동해 돌진과 근접 공격을 담는다."],
        ["23 - 38초", "화산 인근으로 이동해 운석·용암·분화 연출을 보여준다."],
        ["38 - 55초", "UFO로 이동해 외계인의 대시·펀치와 보스 전투를 담는다."],
    ]
    story.append(data_table(demo_rows, [30 * mm, 144 * mm], header=False))

    story.append(PageBreak())
    story += section("03", "실행 방법 및 링크", "심사자는 최종 플레이 URL을 클릭해 최신 데스크톱 브라우저에서 바로 실행할 수 있다.")
    link_rows = [
        ["항목", "링크"],
        ["플레이", link_text(PLAY_URL)],
        ["소스 코드", link_text(SOURCE_URL)],
        ["플레이 영상", link_text(VIDEO_URL)],
    ]
    story.append(data_table(link_rows, [35 * mm, 139 * mm], font_key="link", padding=1.8 * mm))
    story.append(Spacer(1, 2 * mm))
    story.append(
        callout(
            "제출 직전 필수",
            "플레이 URL과 YouTube URL의 대괄호 자리표시자를 실제 링크로 교체하고, 시크릿 창에서 두 링크를 직접 열어 접근 권한과 로딩을 확인한다.",
            background=RED_PALE,
            accent=ORANGE_DARK,
        )
    )
    story.append(Spacer(1, 2 * mm))
    story.append(P("웹 실행", "h2"))
    web_steps = [
        ["1", "플레이 링크를 연다."],
        ["2", "3D 모델과 월드가 로드될 때까지 잠시 기다린다."],
        ["3", "게임 화면을 한 번 클릭한 뒤 키보드와 마우스로 조작한다."],
        ["4", "소리가 자동 재생되지 않으면 화면을 다시 클릭한다."],
    ]
    story.append(data_table(web_steps, [14 * mm, 160 * mm], header=False, padding=1.6 * mm))
    story.append(Spacer(1, 2 * mm))
    story.append(P("로컬 실행 - 전체 소스", "h2"))
    code = Table(
        [[P("git clone https://github.com/seoshinwoo/extinction-pending.git<br/>cd extinction-pending<br/>npm ci<br/>npm run dev", "mono")]],
        colWidths=[174 * mm],
        hAlign="LEFT",
    )
    code.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), INK),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#43515A")),
                ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4 * mm),
                ("TOPPADDING", (0, 0), (-1, -1), 3 * mm),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3 * mm),
            ]
        )
    )
    story.append(code)
    story.append(Spacer(1, 1 * mm))
    story.append(P("터미널에 표시되는 주소(기본값 http://localhost:5173)를 브라우저에서 연다.", "body_small"))
    story.append(P("프로덕션 빌드 확인", "h3"))
    prod = Table(
        [[P("npm run build<br/>npm run preview", "mono")]],
        colWidths=[174 * mm],
        hAlign="LEFT",
    )
    prod.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), INK),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#43515A")),
                ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4 * mm),
                ("TOPPADDING", (0, 0), (-1, -1), 3 * mm),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3 * mm),
            ]
        )
    )
    story.append(prod)
    story.append(Spacer(1, 2 * mm))
    story.append(P("권장 환경", "h2"))
    env_rows = [
        ["브라우저", "최신 Chrome / Edge / Safari 등 WebGL 지원 데스크톱 브라우저"],
        ["입력", "키보드 + 마우스"],
        ["로컬 개발", "Node.js 20.19 이상 또는 22.12 이상, npm"],
        ["기술", "TypeScript 6.0.3, Vite 8.2.0, Babylon.js 9.19.1"],
    ]
    story.append(data_table(env_rows, [37 * mm, 137 * mm], header=False, padding=1.5 * mm))
    story.append(Spacer(1, 2 * mm))
    story.append(
        callout(
            "배포 상태 주의",
            "문서 스냅샷 시점에는 GitHub Pages 배포 설정이 저장소에 없고 예상 Pages URL도 404였다. 배포 완료 후 실제 플레이 URL로 반드시 교체해야 한다.",
            background=YELLOW_PALE,
            accent=YELLOW,
        )
    )
    return story


def ai_tech_story() -> list[Flowable]:
    story: list[Flowable] = []
    story += section(
        "01",
        "AI 활용 개요",
        "Extinction Pending은 참가자가 방향과 품질 기준을 결정하고, OpenAI Codex가 설계 대화·코드 초안·리팩터링·디버깅·문서화를 보조하는 방식으로 개발했다.",
    )
    story.append(
        callout(
            "핵심 원칙",
            "AI의 제안을 그대로 채택하지 않고 실제 저장소 구조, TypeScript 타입, 3D 에셋의 본·애니메이션 이름, 브라우저 성능과 플레이 결과를 기준으로 반복 수정했다.",
            background=BLUE_PALE,
            accent=BLUE,
        )
    )
    story.append(Spacer(1, 4 * mm))
    tool_rows = [
        ["도구", "사용 목적", "산출물"],
        ["OpenAI Codex", "요구사항 구체화, 코드베이스 분석, 구현 초안, 리팩터링, 오류 분석, 반복 개선", "TypeScript/Babylon.js 게임 코드, Blender Python 자동화, 제출 문서"],
        ["OpenAI ImageGen", "실제 T-Rex 게임 화면을 레퍼런스로 키아트·아이콘 시안 생성", "와이드 배너, 썸네일, 파비콘 원본"],
        ["Git / npm", "변경 이력 관리와 정적 빌드 검증", "커밋 기록, 의존성 잠금, 재현 가능한 빌드"],
        ["Blender Python", "AI가 제안한 절차를 실행 가능한 에셋 파이프라인으로 구현", "매머드 메시·리그·Walk/Attack/Death 애니메이션·GLB"],
    ]
    story.append(data_table(tool_rows, [31 * mm, 75 * mm, 68 * mm]))
    story.append(Spacer(1, 4 * mm))
    story.append(P("AI 활용 범위", "h2"))
    story.append(
        two_column_cards(
            [
                ("설계", "모듈 경계, 게임 루프, 상태 머신, 충돌·위험 영역 API 설계", BLUE),
                ("구현", "Babylon.js 장면·지형·파티클·전투·HUD 코드 초안과 개선", ORANGE),
                ("에셋 자동화", "Blender Python 기반 매머드 생성과 GLB 내보내기 파이프라인", GREEN),
                ("검증·문서화", "빌드 오류 점검, 코드·라이선스 감사, 제출 PDF 생성 및 렌더 검수", YELLOW),
            ]
        )
    )
    story.append(P("런타임 AI와의 구분", "h2"))
    story.append(
        callout(
            "생성형 AI는 게임 실행 중 사용되지 않음",
            "매머드와 외계인의 행동은 사전 정의된 상태 머신과 거리·충돌·시간 조건으로 계산된다. 네트워크 호출, 외부 AI API, 모델 추론, 사용자 데이터 전송은 없다.",
            background=GREEN_PALE,
            accent=GREEN,
        )
    )
    story.append(Spacer(1, 3 * mm))
    story.append(P("역할 구분", "h2"))
    role_rows = [
        ["참가자", "게임 콘셉트·우선순위·난이도·시각 방향 결정, 기능 선택, 플레이 확인, 최종 통합과 제출"],
        ["AI", "대안 제시, 코드 초안, 기존 코드 문맥 분석, 복잡한 로직 분해, 오류 원인 후보와 수정안 제안"],
    ]
    story.append(data_table(role_rows, [34 * mm, 140 * mm], header=False))

    story.append(PageBreak())
    story += section("02", "AI 협업 워크플로", "짧은 구현 주기를 반복해 대형 기능을 단계적으로 통합했다.")
    workflow = [
        ["1", "목표 정의", "참가자가 원하는 플레이 경험과 완료 기준을 자연어로 제시"],
        ["2", "문맥 분석", "AI가 관련 파일·타입·에셋 구조·기존 제약을 먼저 확인"],
        ["3", "구현", "모듈 단위로 코드 또는 Blender 스크립트 작성"],
        ["4", "정적 검증", "TypeScript 타입 검사와 Vite 프로덕션 빌드 수행"],
        ["5", "플레이 확인", "카메라·이동·충돌·애니메이션·성능을 실제 브라우저에서 관찰"],
        ["6", "후속 수정", "오동작과 체감 문제를 구체화해 AI에 전달하고 최소 범위로 개선"],
        ["7", "이력 보존", "의미 있는 단위로 커밋해 개발 과정을 유지"],
    ]
    story.append(data_table(workflow, [12 * mm, 28 * mm, 134 * mm], header=False))
    story.append(Spacer(1, 4 * mm))
    story.append(P("저장소 진화 기록", "h2"))
    timeline = [
        ["날짜 / 커밋", "주요 결과"],
        ["08.06 / babbeec", "Vite·TypeScript·Babylon.js 초기 프로젝트와 Pages 워크플로 초안"],
        ["08.07 / a59ce38", "T-Rex GLB 연결과 기본 캐릭터 장면"],
        ["08.08 / e8cbd9b", "Game·Input·Player·World 모듈 분리, 이동·카메라·월드 구조"],
        ["08.08 / c42d3e7", "운석 낙하 시스템 도입"],
        ["08.09 / 0887a31", "절차적 지형, 충돌·위험 판정, 화산·UFO·외계인·매머드, HUD, 에셋 스크립트"],
        ["08.09 / 5e75982", "운석 비주얼·파티클·거리 기반 최적화 대폭 개선"],
        ["08.10 / 56ba17a", "용암과 운석 기능 향상"],
        ["08.10 / 작업 트리", "전투, HP·기력, 충돌 리그, 매머드 무리·행동 AI, 외계인 보스 행동 고도화"],
    ]
    story.append(data_table(timeline, [42 * mm, 132 * mm]))
    story.append(Spacer(1, 4 * mm))
    story.append(
        callout(
            "기록 방식",
            "Git 커밋에는 프롬프트 원문이 포함되지 않는다. 아래 대표 프롬프트는 실제 개발 결과와 반복 지시의 핵심을 보존하도록 요약·재구성한 예시다.",
            background=YELLOW_PALE,
            accent=YELLOW,
        )
    )

    story.append(PageBreak())
    story += section("03", "대표 프롬프트와 적용 결과 - 1", "원문 전체 대신 기술 의도, 제약, 완료 기준을 중심으로 재구성했다.")
    prompts_1 = [
        (
            "P01 / 게임 구조와 기본 조작",
            "Babylon.js와 TypeScript로 T-Rex를 조작하는 3D 웹 게임 구조를 Game, Input, Player, World 모듈로 분리해 구현해줘. W/S 이동, A/D 회전, 애니메이션 전환, 추적 카메라를 포함하고 TypeScript strict 설정에서 빌드되게 해줘.",
            "Game.ts, Input.ts, Player.ts, World.ts로 책임을 분리하고 렌더 루프·카메라 타깃·키보드 입력을 연결했다.",
        ),
        (
            "P02 / 대형 절차적 지형",
            "20,000 단위의 대형 지형을 만들고 고도 함수와 프랙탈 노이즈로 초원·토양·암석을 표현해줘. 숲과 바위는 thin instance를 활용해 브라우저 성능을 유지하고, 지면 높이·맵 경계·대피소 판정 API를 제공해줘.",
            "5 x 5 청크 지형, 고도 샘플링, 지형색, 숲·암석·운석 대피소와 충돌 월드를 구현했다.",
        ),
        (
            "P03 / 운석 시스템과 최적화",
            "운석이 월드 전역과 플레이어 주변에 반복 낙하하도록 구현해줘. 낙하 예고, 충돌, 잔해, 화염·연기·불씨 효과를 포함하고, 비싼 시각 효과는 거리 기반으로 활성화해 프레임을 안정화해줘.",
            "월드 120개 + 주변 30개 운석, LOD 히스테리시스, 공유 파티클, 착탄 표식·섬광·잔해를 구현했다.",
        ),
        (
            "P04 / 화산·용암 연출",
            "화산 GLB 표면을 분석해 분화 연출과 용암 흐름을 구현해줘. 화산탄, 재, 화염, 용암 위험 구역, 플레이어 접촉 판정을 포함하고 지형과 모델 표면을 따라 자연스럽게 보이게 해줘.",
            "화산 메시 기반 용암 오버레이, GlowLayer, 화산탄, 재·화염·불씨 파티클, 접촉 API를 통합했다.",
        ),
    ]
    for title, prompt, result in prompts_1:
        block = Table(
            [[P(title, "h3")], [P(f"<b>요약 프롬프트</b><br/>{prompt}", "prompt")], [P(f"<b>적용 결과</b><br/>{result}", "body_small")]],
            colWidths=[174 * mm],
            hAlign="LEFT",
        )
        block.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), INK),
                    ("TEXTCOLOR", (0, 0), (-1, 0), WHITE),
                    ("BACKGROUND", (0, 1), (-1, 1), WHITE),
                    ("BACKGROUND", (0, 2), (-1, 2), PAPER_2),
                    ("BOX", (0, 0), (-1, -1), 0.45, LINE),
                    ("LEFTPADDING", (0, 0), (-1, -1), 3.2 * mm),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 3.2 * mm),
                    ("TOPPADDING", (0, 0), (-1, -1), 2.4 * mm),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2.4 * mm),
                ]
            )
        )
        story.append(block)
        story.append(Spacer(1, 3 * mm))

    story.append(PageBreak())
    story += section("04", "대표 프롬프트와 적용 결과 - 2", "캐릭터 에셋 자동화와 전투 행동은 재현성, 애니메이션 동기화, 충돌 정확도를 중심으로 개선했다.")
    prompts_2 = [
        (
            "P05 / 매머드 에셋 자동 생성",
            "Blender Python만으로 로우폴리 매머드 메시, 골격, Walk·Attack·Death 애니메이션을 생성하고 GLB로 내보내는 재현 가능한 스크립트를 작성해줘. 외부 유료 에셋 없이 프로젝트 전용 원본이 되게 해줘.",
            "create_mammoth_asset.py가 모델·리그·애니메이션·저작권 메타데이터를 한 번에 생성한다.",
        ),
        (
            "P06 / 적 행동과 전투",
            "매머드와 외계인에 상태 머신을 적용해 탐지, 추적, 돌진·대시, 공격, 후퇴, 피격, 사망을 구현해줘. 공격 판정은 애니메이션 타이밍에 맞추고 본 위치 기반 충돌 구체로 정확도를 높여줘.",
            "매머드의 wander/approach/charge/attack/retreat/give-up와 외계인의 dormant/waiting/dashing/punching/dead 상태를 구현했다.",
        ),
        (
            "P07 / 검증과 최소 수정",
            "현재 코드를 npm run build로 검증하고 TypeScript 오류와 런타임 가능성을 점검해줘. 원인을 관련 모듈까지 추적한 뒤 기존 동작을 보존하는 최소 범위 수정안을 적용해줘.",
            "타입 오류, GLB 노드·애니메이션 이름, 충돌 경계, 로딩 경로를 반복 점검하는 기준으로 사용했다.",
        ),
    ]
    for title, prompt, result in prompts_2:
        block = Table(
            [[P(title, "h3")], [P(f"<b>요약 프롬프트</b><br/>{prompt}", "prompt")], [P(f"<b>적용 결과</b><br/>{result}", "body_small")]],
            colWidths=[174 * mm],
            hAlign="LEFT",
        )
        block.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), INK),
                    ("BACKGROUND", (0, 1), (-1, 1), WHITE),
                    ("BACKGROUND", (0, 2), (-1, 2), PAPER_2),
                    ("BOX", (0, 0), (-1, -1), 0.45, LINE),
                    ("LEFTPADDING", (0, 0), (-1, -1), 3.2 * mm),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 3.2 * mm),
                    ("TOPPADDING", (0, 0), (-1, -1), 2.5 * mm),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5 * mm),
                ]
            )
        )
        story.append(block)
        story.append(Spacer(1, 3 * mm))
    story.append(P("프롬프트 개선 방식", "h2"))
    refinement = [
        ["초기 지시", "기능 중심: 무엇을 만들지 정의"],
        ["두 번째 지시", "기존 타입·에셋 노드·애니메이션 이름·성능 제약 추가"],
        ["플레이 피드백", "체감 속도, 충돌 누락, 카메라 가독성, 공격 타이밍 등 관찰 결과 전달"],
        ["수정 지시", "원인 범위를 좁히고 기존 기능을 보존하는 최소 변경 요청"],
        ["완료 판단", "빌드 성공뿐 아니라 실제 장면에서 시각·조작 결과까지 확인"],
    ]
    story.append(data_table(refinement, [35 * mm, 139 * mm], header=False))
    story.append(Spacer(1, 4 * mm))
    story.append(
        callout(
            "중요",
            "대표 프롬프트는 원문 인용이 아니라 개발 과정의 핵심 지시를 재구성한 기록이다. 제출 시 원 대화 로그를 요구받는 경우 Codex 작업 기록과 함께 대조한다.",
            background=YELLOW_PALE,
            accent=YELLOW,
        )
    )

    story.append(PageBreak())
    story += section("05", "기술 구조와 AI 보조 내역", "AI는 서로 강하게 연결된 3D 시스템을 작은 책임 단위로 나누고 인터페이스를 맞추는 데 집중적으로 활용됐다.")
    architecture = [
        ["영역", "핵심 모듈", "AI 보조 내용", "참가자 확인 기준"],
        ["게임 루프", "Game / Input / Player", "입력 상태·프레임 갱신·HUD 분리", "조작 감각, HP·기력 표시, 카메라"],
        ["월드", "World / Terrain", "청크 지형·노이즈·인스턴싱·높이 API", "길찾기 가독성, 경계, 프레임"],
        ["재난", "MeteorSystem / VolcanoSystem / HazardWorld", "LOD, 공유 파티클, 용암·화산탄·접촉 구조", "연출 밀도, 충돌, 성능"],
        ["전투", "Combat / CollisionRig / CollisionWorld", "본 기반 충돌 구체·부채꼴 공격·피격 플래시", "타격 타이밍, 오판정, 지형 끼임"],
        ["적 AI", "Mammoth / MammothHerd / Alien", "상태 머신·탐지·추적·돌진·후퇴·사망", "예고 가능성, 난이도, 목표 구역"],
        ["에셋", "Blender scripts / GLB loaders", "절차 생성·내보내기·애니메이션 검증", "모델 비율, 본 이름, 재생 상태"],
    ]
    story.append(data_table(architecture, [25 * mm, 42 * mm, 61 * mm, 46 * mm], font_key="table"))
    story.append(Spacer(1, 4 * mm))
    story.append(P("대표 설계 포인트", "h2"))
    points = [
        ["거리 기반 비용 제어", "운석은 전체 수량을 시뮬레이션하되 모델·충돌·잔해·파티클은 플레이어 거리별로 활성화한다."],
        ["재현 가능한 랜덤", "매머드는 고정 시드 의사난수와 고정 스폰 지점을 사용해 테스트 결과를 비교할 수 있다."],
        ["애니메이션 동기 전투", "공격 시작과 실제 타격 시점을 분리하고 본의 월드 위치에서 공격 범위를 계산한다."],
        ["데이터 분리", "지형은 높이·경계·충돌·대피소 API를 제공하고 캐릭터·재난 시스템은 구현 세부에 직접 의존하지 않는다."],
    ]
    story.append(data_table(points, [43 * mm, 131 * mm], header=False))
    story.append(Spacer(1, 4 * mm))
    story.append(P("검증 절차", "h2"))
    checks = [
        ["정적", "TypeScript strict 타입 검사, npm run build, 의존성 잠금 확인"],
        ["에셋", "GLB 노드·본·애니메이션 이름과 내장 메타데이터 확인"],
        ["기능", "이동·질주·공격, 적 상태 전환, 지형·충돌, HUD 갱신 관찰"],
        ["성능", "비싼 효과의 거리 기반 활성화, 공유 파티클, thin instance 사용"],
        ["제출", "공개 저장소·링크 접근성, PDF 텍스트 추출과 페이지 렌더링 검수"],
    ]
    story.append(data_table(checks, [31 * mm, 143 * mm], header=False))
    story.append(Spacer(1, 4 * mm))
    story.append(
        callout(
            "사람 중심의 완료 기준",
            "AI 응답의 종료가 기능 완료를 뜻하지 않는다. 참가자가 실제 플레이에서 조작·시각·성능을 확인하고, 문제를 다시 구체화해 다음 수정 주기로 넘기는 방식으로 품질을 높였다.",
            background=GREEN_PALE,
            accent=GREEN,
        )
    )

    story.append(PageBreak())
    story += section("06", "외부 에셋 및 오픈소스 출처", "저장소 파일과 원본 페이지의 모델 구조·애니메이션·텍스처 해시를 대조해 3D 에셋 출처를 확인했다.")
    assets = [
        ["에셋", "제작자 / 출처", "라이선스"],
        ["T-Rex", link_text("https://quaternius.com/packs/animateddinosaurs.html", "Quaternius - Animated Dinosaur Pack"), "CC0"],
        ["Alien", link_text("https://quaternius.com/packs/animatedalien.html", "Quaternius - Animated Alien Pack"), "CC0"],
        ["Comet", link_text("https://poly.pizza/m/ffzZSJOorck", "Poly by Google via Poly Pizza"), "CC BY 3.0"],
        ["Flying saucer", link_text("https://poly.pizza/m/b0N_HeT_Ttb", "Poly by Google via Poly Pizza"), "CC BY 3.0"],
        ["Volcano", link_text("https://poly.pizza/m/dwSigTeSMCo", "Poly by Google via Poly Pizza"), "CC BY 3.0"],
        ["Mammoth", "프로젝트 자체 제작 - scripts/create_mammoth_asset.py", "프로젝트 원본"],
        ["키아트·파비콘", "OpenAI ImageGen - 실제 T-Rex 화면을 참조해 생성 후 리사이즈", "AI 생성물"],
    ]
    story.append(data_table(assets, [36 * mm, 100 * mm, 38 * mm], font_key="table"))
    story.append(Spacer(1, 2.5 * mm))
    story.append(P(f"CC BY 3.0 전문: {link_text('https://creativecommons.org/licenses/by/3.0/')}", "body_small"))
    story.append(Spacer(1, 4 * mm))
    story.append(P("오픈소스", "h2"))
    oss = [
        ["패키지", "버전", "라이선스", "공식 저장소"],
        ["@babylonjs/core", "9.19.1", "Apache-2.0", link_text("https://github.com/BabylonJS/Babylon.js", "Babylon.js")],
        ["@babylonjs/loaders", "9.19.1", "Apache-2.0", link_text("https://github.com/BabylonJS/Babylon.js", "Babylon.js")],
        ["TypeScript", "6.0.3", "Apache-2.0", link_text("https://github.com/microsoft/TypeScript", "microsoft/TypeScript")],
        ["Vite", "8.2.0", "MIT", link_text("https://github.com/vitejs/vite", "vitejs/vite")],
    ]
    story.append(data_table(oss, [46 * mm, 25 * mm, 34 * mm, 69 * mm], font_key="table"))
    story.append(Spacer(1, 3 * mm))
    story.append(P("기타 전이 의존성의 정확한 버전과 라이선스는 package-lock.json을 기준으로 확인한다.", "caption"))
    story.append(Spacer(1, 4 * mm))
    story.append(PageBreak())
    story += section(
        "07",
        "AI 생성 시각물·사운드·자체 제작 요소",
        "외부 3D 모델과 별도로, 이미지 생성 과정과 무료 사운드 사용 내역, 프로젝트에서 직접 생성한 요소를 기록한다.",
    )
    story.append(P("사운드 효과", "h2"))
    story.append(
        callout(
            "Mixkit Sound Effects Free License",
            "게임 효과음 13개를 Mixkit에서 획득했다. 개인·상업 프로젝트에 사용할 수 있고 출처 표기는 필수가 아니다. SFX ID: 공룡 공격 13·사망 1976·걷기 1274, 매머드 포효/공격 306·사망 1970·걷기 1974, 화산 2441, 운석 1704, 외계인 조우 2425·대시 2550·사망 2547, UFO 2740. "
            + link_text("https://mixkit.co/free-sound-effects/", "원본 카탈로그")
            + " / "
            + link_text("https://mixkit.co/license/", "라이선스 확인"),
            background=BLUE_PALE,
            accent=BLUE,
        )
    )
    story.append(Spacer(1, 2 * mm))
    sound_rows = [
        ["그룹", "Mixkit 원제 / SFX ID"],
        ["T-Rex", "Aggressive beast roar #13 · Dinosaur monster roar #1976 · Crunchy road fast walking loop #1274"],
        ["Mammoth", "Beast long Roar #306(포효·공격 공용) · Big monster roar #1970 · Giant monster footstep #1974"],
        ["재난", "Erupting volcano #2441 · Explosion hit #1704"],
        ["Alien / UFO", "Alien world trailer intro #2425 · Alien radio frequency connection #2550 · Alien radio communication #2547 · Alien spaceship landing slowly #2740"],
    ]
    story.append(data_table(sound_rows, [34 * mm, 140 * mm], padding=1.8 * mm))
    story.append(Spacer(1, 3 * mm))
    story.append(P("프로젝트 자체 생성 요소", "h2"))
    own = [
        ["절차적 매머드", "Blender Python으로 메시·리그·애니메이션·GLB를 재생성 가능"],
        ["지형·배치", "고도 함수, 색상, 숲·바위·대피소 배치를 TypeScript로 생성"],
        ["시각 효과", "운석 불꽃, 연기, 불씨, 용암, 재, 하늘 셰이더와 텍스처를 런타임 생성"],
        ["게임 로직", "입력, 상태 머신, 전투, 충돌, HUD와 최적화 로직"],
    ]
    story.append(data_table(own, [43 * mm, 131 * mm], header=False))
    story.append(Spacer(1, 4 * mm))
    story.append(
        callout(
            "ImageGen 프롬프트 요약",
            "실제 T-Rex 모델 화면을 참조로 제공하고 밝은 초록 로우폴리 T-Rex, 폭발하는 화산, 낙하 운석, 작은 UFO, 텍스트·로고·UI·워터마크 없음이라는 구도·스타일 제약을 지정했다. 생성 결과를 와이드 배너·썸네일·정사각형 아이콘으로 선정·리사이즈하고 시각 검수했다.",
            background=ORANGE_PALE,
            accent=ORANGE,
        )
    )

    story.append(PageBreak())
    story += section("08", "투명성·한계·재현성", "AI 활용 사실과 실제 게임 기능을 구분해 심사자가 개발 과정을 재현하고 판단할 수 있도록 기록한다.")
    transparency = [
        ["구분", "내용"],
        ["AI가 한 일", "설계 대화, 구현 대안, 코드 초안, 리팩터링, 오류 원인 분석, 에셋 자동화 스크립트와 문서 작성 보조"],
        ["참가자가 한 일", "콘셉트·우선순위·수치·시각 방향 결정, 제안 선택, 실행·플레이 확인, 최종 통합·커밋·제출"],
        ["게임 속 적 AI", "생성형 모델이 아니라 명시적 상태 머신. 입력은 거리·시간·충돌이며 출력은 이동·공격·상태 전환"],
        ["데이터 처리", "게임 실행 중 외부 AI 서비스 호출 없음. 플레이 데이터와 개인정보를 전송하지 않음"],
        ["프롬프트 기록", "본 문서의 프롬프트는 개발 결과를 바탕으로 요약·재구성. Git에는 원문 대화 로그가 포함되지 않음"],
    ]
    story.append(data_table(transparency, [38 * mm, 136 * mm]))
    story.append(Spacer(1, 5 * mm))
    story.append(P("현재 빌드의 확인된 한계", "h2"))
    limitations = [
        ["승패 전환", "외계인 격파 뒤 자동 승리 화면이 없고, HP 0 뒤 자동 게임오버 화면도 없다."],
        ["환경 피해", "운석·용암은 시각·충돌·접촉 정보가 있으나 현재 Player HP 피해로 연결되지 않았다."],
        ["배포", "문서 스냅샷 시점의 GitHub Pages 설정이 저장소에 없고 예상 URL은 404였다."],
        ["작업 트리", "현재 WAV 사운드와 다수 전투 변경이 아직 커밋되지 않아 제출 전 소스 이력에 포함해야 한다."],
    ]
    story.append(data_table(limitations, [38 * mm, 136 * mm], header=False, row_backgrounds=(YELLOW_PALE, WHITE)))
    story.append(Spacer(1, 5 * mm))
    story.append(P("재현 방법", "h2"))
    repro = Table(
        [[P("git clone https://github.com/seoshinwoo/extinction-pending.git<br/>cd extinction-pending<br/>npm ci<br/>npm run build<br/>npm run preview", "mono")]],
        colWidths=[174 * mm],
        hAlign="LEFT",
    )
    repro.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), INK),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#43515A")),
                ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4 * mm),
                ("TOPPADDING", (0, 0), (-1, -1), 3 * mm),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3 * mm),
            ]
        )
    )
    story.append(repro)
    story.append(Spacer(1, 5 * mm))
    story.append(
        callout(
            "최종 제출 체크",
            "1) Pages 배포 및 실제 URL 확인  2) YouTube 링크 입력  3) 승패·환경 피해가 추가되면 게임 소개서 갱신  4) WAV와 현재 작업 트리 커밋  5) 동일 커밋으로 최종 빌드 검증",
            background=ORANGE_PALE,
            accent=ORANGE,
        )
    )
    story.append(Spacer(1, 5 * mm))
    story.append(P("소스 저장소", "h2"))
    story.append(P(link_text(SOURCE_URL), "link"))
    story.append(Spacer(1, 6 * mm))
    story.append(P("이 문서는 현재 저장소 코드, package-lock.json, Git 이력, GLB 메타데이터와 원본 에셋 페이지를 교차검증해 작성했다.", "caption"))
    return story


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    build_doc(
        OUTPUT_DIR / "Extinction_Pending_게임_소개_및_설명.pdf",
        game_guide_story(),
        doc_type="게임 소개 및 설명서",
        subtitle="대멸종 속을 질주해 마지막 UFO를 향하라.\n3D WEB SURVIVAL ACTION",
        badge="GAME GUIDE / SUBMISSION EDITION",
        label="GAME GUIDE",
        total_pages=4,
    )
    build_doc(
        OUTPUT_DIR / "Extinction_Pending_AI_활용_기술_문서.pdf",
        ai_tech_story(),
        doc_type="AI 활용 기술 문서",
        subtitle="사람의 판단과 AI의 구현 보조로 완성한\n브라우저 기반 3D 생존 액션 개발 기록",
        badge="AI TECHNICAL REPORT / SUBMISSION EDITION",
        label="AI TECHNICAL REPORT",
        total_pages=9,
    )


if __name__ == "__main__":
    main()
