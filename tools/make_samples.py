# -*- coding: utf-8 -*-
r"""
KMAP 예시 데이터 생성기 (결정적 — 시드 고정)

세 가지 예시를 만든다. 각 예시는 "사용자가 폴더를 드롭했을 때 브라우저가 만드는 것과
똑같은 형태"(path/mtime/size/text 배열)로 저장된다 — 예시가 파이프라인을 우회하지 않게.

  1) photos : 일반인      — 사진 1년치 메타데이터
  2) notes  : 지식노동자   — 마크다운 노트 볼트(위키링크 포함)
  3) work   : 실무자      — 업무 프로젝트 폴더(회의록·보고서·도면·메일)

출력: ..\samples\photos.json / notes.json / work.json / _manifest.json
"""
import json
import os
import random
from datetime import datetime, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "samples")
BASE = datetime(2026, 1, 4, 9, 0, 0)


def ts(day_offset, hour=10, minute=0):
    return int((BASE + timedelta(days=day_offset, hours=hour - 9, minutes=minute)).timestamp() * 1000)


# ────────────────────────────────────────────────────────────────────
# 1) 사진 1년
# ────────────────────────────────────────────────────────────────────
PHOTO_TOPICS = [
    # (앨범명, 장소들, 장면 태그, 인물, 시작일, 기간(일), 사진 수)
    # 여행·출장은 짧고 굵게, 일상 앨범은 1년 내내 — 지층(시간축) 뷰가 실제로 읽히도록 현실을 반영한다
    ("제주 여행",   ["성산 일출봉", "협재 해변", "한라산 어리목", "서귀포 올레시장"],
     ["바다 해변 파도 모래", "일출 하늘 구름 풍경", "등산 숲 나무 능선", "시장 음식 골목 간판"],
     ["가족 3명", "아내", "혼자"], 95, 5, 46),
    ("부산 출장",   ["광안리", "해운대 마린시티", "부산역", "감천문화마을"],
     ["야경 도시 불빛 다리", "호텔 창밖 스카이라인", "기차역 플랫폼 이동", "골목 벽화 계단 마을"],
     ["동료 2명", "혼자"], 172, 3, 28),
    ("도쿄 휴가",   ["시부야", "아사쿠사", "신주쿠 교엔", "츠키지"],
     ["횡단보도 인파 네온", "절 신사 등불 전통", "공원 잔디 벚나무", "시장 초밥 생선 음식"],
     ["아내", "가족 3명"], 250, 6, 52),
    ("집밥 기록",   ["집 주방", "집 식탁"],
     ["요리 파스타 접시 음식", "김치찌개 국물 밥상", "베이킹 빵 오븐 반죽", "커피 원두 드립"],
     ["혼자", "가족 3명"], 4, 330, 64),
    ("반려견 콩이", ["동네 공원", "한강 산책로", "동물병원", "거실"],
     ["강아지 산책 잔디 목줄", "강아지 낮잠 소파 담요", "병원 진료 검진", "공놀이 뛰는 모습"],
     ["콩이", "아이", "혼자"], 8, 336, 58),
    ("주말 등산",   ["북한산 백운대", "관악산 연주대", "청계산 매봉"],
     ["능선 바위 정상 표지석", "숲길 계단 등산로", "도시락 김밥 휴식", "일몰 능선 실루엣"],
     ["동호회 6명", "혼자"], 30, 300, 34),
    ("아이 성장",   ["집 거실", "어린이집", "놀이터", "할머니 댁"],
     ["아이 웃음 클로즈업", "생일 케이크 촛불 파티", "미끄럼틀 놀이터 모래", "첫걸음 걷기 기록"],
     ["아이", "가족 3명", "할머니"], 2, 345, 72),
    ("사무실 일상", ["회사 데스크", "회의실", "구내식당", "옥상"],
     ["모니터 코드 작업 화면", "화이트보드 회의 메모", "점심 식판 구내식당", "커피 브레이크 휴식"],
     ["동료 2명", "혼자"], 6, 322, 46),
]


def gen_photos():
    rnd = random.Random(20260818)
    files = []
    for album, places, scenes, people, start, span, count in PHOTO_TOPICS:
        for i in range(count):
            d = start + rnd.randint(0, span)
            hour = rnd.randint(7, 21)
            minute = rnd.randint(0, 59)
            dt = BASE + timedelta(days=d, hours=hour - 9, minutes=minute)
            place = rnd.choice(places)
            scene = rnd.choice(scenes)
            who = rnd.choice(people)
            name = "IMG_%s_%02d%02d%02d.jpg" % (dt.strftime("%Y%m%d"), hour, minute, rnd.randint(0, 59))
            files.append({
                "path": "사진/%s/%s/%s" % (dt.strftime("%Y-%m"), album, name),
                "mtime": int(dt.timestamp() * 1000),
                "size": rnd.randint(1_800_000, 5_400_000),
                # 사진의 "본문" = 카메라·기기가 만들어낸 메타데이터와 태그
                "text": "앨범 %s 장소 %s 장면 %s 인물 %s 촬영 %s" % (
                    album, place, scene, who, dt.strftime("%Y년 %m월 %d일")),
            })
    files.sort(key=lambda f: f["mtime"])
    return files


# ────────────────────────────────────────────────────────────────────
# 2) 노트 볼트
# ────────────────────────────────────────────────────────────────────
NOTE_TOPICS = {
    "글쓰기": {
        "folder": "01 글쓰기",
        "vocab": "문장 초고 퇴고 리듬 문단 구조 서술 화자 시점 어휘 군더더기 능동태 호흡",
        "titles": ["초고는 쓰레기여도 된다", "문단의 호흡", "능동태로 바꾸기", "퇴고 체크리스트",
                    "제목 짓는 법", "서술 시점 정하기", "군더더기 잘라내기", "쓰기 루틴 만들기",
                    "독자를 상정하기", "글의 뼈대 먼저"],
    },
    "독서": {
        "folder": "02 독서",
        "vocab": "책 저자 인용 발췌 논지 반박 서평 챕터 밑줄 재독 요약 맥락",
        "titles": ["몰입 flow 정리", "사피엔스 3장 발췌", "아주 작은 습관의 힘 요약", "총 균 쇠 반박 메모",
                    "생각에 관한 생각 체계1", "린 스타트업 핵심", "제로 투 원 인용", "디자인의 디자인 서평",
                    "재독 목록 2026", "밑줄 모음 1분기"],
    },
    "생산성": {
        "folder": "03 생산성",
        "vocab": "습관 루틴 시간 집중 방해 알림 우선순위 작업 목록 회고 주간 계획 에너지",
        "titles": ["아침 루틴 재설계", "딥워크 블록 실험", "알림 전부 끄기", "주간 회고 양식",
                    "우선순위 3개 규칙", "할 일 목록이 늘 실패하는 이유", "에너지 관리가 시간관리보다",
                    "회의를 줄인 결과", "메모 앱 정리", "분기 목표 점검"],
    },
    "프로그래밍": {
        "folder": "04 프로그래밍",
        "vocab": "코드 함수 리팩터링 테스트 버그 배포 의존성 성능 캐시 로그 타입 구조",
        "titles": ["리팩터링 원칙 정리", "테스트를 먼저 쓰기", "성능 병목 찾는 순서", "캐시 무효화 함정",
                    "타입으로 버그 막기", "배포 체크리스트", "의존성 줄이기", "로그 설계",
                    "코드리뷰에서 볼 것", "브라우저 렌더 파이프라인"],
    },
    "요리": {
        "folder": "05 요리",
        "vocab": "재료 불조절 소금 간 육수 팬 오븐 발효 반죽 시간 온도 레시피",
        "titles": ["파스타 면수의 역할", "김치찌개 육수 비율", "빵 반죽 수분율", "스테이크 굽기 온도",
                    "간을 맞추는 순서", "오븐 예열이 중요한 이유", "발효종 관리", "칼 가는 주기"],
    },
    "운동": {
        "folder": "06 운동",
        "vocab": "근력 유산소 세트 반복 자세 회복 수면 단백질 부상 스트레칭 기록 강도",
        "titles": ["스쿼트 자세 교정", "주 3회 분할 루틴", "회복이 훈련의 절반", "단백질 섭취량 계산",
                    "달리기 케이던스", "부상 이후 복귀", "수면과 수행능력", "기록 남기는 법"],
    },
    "여행계획": {
        "folder": "07 여행",
        "vocab": "일정 항공 숙소 예산 동선 예약 짐 환전 보험 현지 교통 날씨",
        "titles": ["도쿄 5일 동선", "항공권 싸게 사는 시점", "숙소 위치 고르는 기준", "여행 예산 표",
                    "짐 싸기 목록", "환전과 카드", "우천 대비 대안 일정"],
    },
    "재테크": {
        "folder": "08 재테크",
        "vocab": "자산 배분 지수 수수료 복리 리스크 현금흐름 세금 연금 적립 변동성",
        "titles": ["자산 배분 원칙", "수수료가 복리를 깎는다", "연금계좌 활용", "현금흐름 표 만들기",
                    "변동성과 감정", "세금 고려한 매도 순서"],
    },
}

NOTE_BODY = (
    "## 요점\n{lead}\n\n"
    "{vocab_line}\n\n"
    "## 메모\n"
    "- {b1}\n- {b2}\n- {b3}\n\n"
    "## 연결\n{links}\n"
)


def gen_notes():
    rnd = random.Random(915)
    # 먼저 제목·경로를 확정해야 위키링크를 걸 수 있다
    entries = []
    for topic, spec in NOTE_TOPICS.items():
        for t in spec["titles"]:
            entries.append({"topic": topic, "title": t, "folder": spec["folder"]})
    by_topic = {}
    for e in entries:
        by_topic.setdefault(e["topic"], []).append(e)

    files = []
    day = 0
    for idx, e in enumerate(entries):
        spec = NOTE_TOPICS[e["topic"]]
        words = spec["vocab"].split()
        rnd.shuffle(words)
        # 링크: 같은 주제 안에서 2~3개, 가끔 다른 주제로 1개(주제 간 다리)
        same = [x for x in by_topic[e["topic"]] if x["title"] != e["title"]]
        picks = rnd.sample(same, min(len(same), rnd.randint(2, 3)))
        if rnd.random() < 0.28:
            other_topic = rnd.choice([t for t in by_topic if t != e["topic"]])
            picks.append(rnd.choice(by_topic[other_topic]))
        links = "\n".join("- [[%s]]" % p["title"] for p in picks)
        body = NOTE_BODY.format(
            lead="%s에 대해 정리한다. %s" % (e["title"], " ".join(words[:6])),
            vocab_line=" ".join(words[:10]),
            b1=" ".join(rnd.sample(words, 4)),
            b2=" ".join(rnd.sample(words, 4)),
            b3=" ".join(rnd.sample(words, 4)),
            links=links,
        )
        text = "# %s\n\n%s" % (e["title"], body)
        day += rnd.randint(1, 4)
        files.append({
            "path": "노트/%s/%s.md" % (e["folder"], e["title"]),
            "mtime": ts(day, rnd.randint(8, 23), rnd.randint(0, 59)),
            "size": len(text.encode("utf-8")),
            "text": text,
        })

    # 인덱스·일지 몇 장 (허브 노트 — 그래프에서 중심성이 높게 나온다)
    for topic, spec in NOTE_TOPICS.items():
        titles = [x["title"] for x in by_topic[topic]]
        text = "# %s MOC\n\n%s 주제 모음.\n\n%s\n" % (
            topic, topic, "\n".join("- [[%s]]" % t for t in titles))
        day += 2
        files.append({
            "path": "노트/00 MOC/%s MOC.md" % topic,
            "mtime": ts(day, 21, 30),
            "size": len(text.encode("utf-8")),
            "text": text,
        })
    files.sort(key=lambda f: f["mtime"])
    return files


# ────────────────────────────────────────────────────────────────────
# 3) 업무 프로젝트 폴더
# ────────────────────────────────────────────────────────────────────
WORK_PHASES = [
    ("01_기획", "기획 요구사항 범위 일정 예산 이해관계자 목표 산출물 승인",
     ["착수보고서", "요구사항 정의서", "범위기술서", "일정계획", "예산계획", "이해관계자 목록"]),
    ("02_설계", "설계 도면 레이아웃 배치 구조 층고 동선 간섭 검토 치수",
     ["기본설계 검토", "평면 배치 대안A", "평면 배치 대안B", "구조 협의", "동선 검토", "간섭 검토 결과",
      "층고 결정", "설계변경 01"]),
    ("03_견적", "견적 단가 물량 산출 계약 발주 협력사 비교 조정 예비비",
     ["물량 산출서", "단가 비교표", "협력사 견적 3사", "계약 조건 검토", "예비비 산정"]),
    ("04_시공", "시공 공정 자재 반입 안전 검측 현장 사진 지연 인력 장비",
     ["착공 신고", "주간 공정표 03월", "주간 공정표 04월", "자재 반입 확인", "안전 점검 03월",
      "검측 요청 01", "검측 요청 02", "현장 사진 정리", "공정 지연 보고"]),
    ("05_검토", "검토 품질 지적 시정 재검 승인 기준 규정 준수 리스크",
     ["1차 검토 의견", "시정 조치 계획", "재검 결과", "품질 기준 대조", "리스크 등록부"]),
    ("06_정산", "정산 기성 청구 세금계산서 정산서 잔여 검수 완료 인수인계",
     ["기성 1회차", "기성 2회차", "최종 정산서", "검수 확인서", "인수인계 목록"]),
]
WORK_KINDS = [
    (".md", "회의록", 0.30),
    (".md", "보고서", 0.28),
    (".txt", "메일", 0.16),
    (".xlsx", "표", 0.14),
    (".dwg", "도면", 0.07),
    (".jpg", "사진", 0.05),
]
ATTENDEES = ["김PM", "이설계", "박구조", "최시공", "정품질", "한발주처", "오협력사"]


def gen_work():
    rnd = random.Random(4242)
    files = []
    day = 0
    for phase_folder, vocab, docs in WORK_PHASES:
        words = vocab.split()
        # 실제 업무 폴더처럼 개정본이 쌓인다 (v1, v2 ...) — 같은 문서의 시간축 계열이 생긴다
        expanded = []
        for doc in docs:
            revs = rnd.choices([1, 2, 3, 4], weights=[36, 30, 22, 12])[0]
            for r in range(revs):
                expanded.append(doc if r == 0 else "%s_v%d" % (doc, r + 1))
        for doc in expanded:
            day += rnd.randint(0, 2)
            ext, kind, _ = rnd.choices(WORK_KINDS, weights=[w for *_, w in WORK_KINDS])[0]
            who = rnd.sample(ATTENDEES, rnd.randint(2, 4))
            if ext in (".dwg", ".jpg", ".xlsx"):
                # 본문이 없는 파일 — 파일명·경로·시간만으로 연결된다(현실 그대로)
                text = "%s %s %s" % (phase_folder, doc, " ".join(rnd.sample(words, 4)))
            else:
                text = (
                    "# %s\n\n일자 %s\n참석 %s\n\n## 내용\n%s\n\n## 결정\n- %s\n- %s\n\n## 조치\n- %s (담당 %s)\n"
                    % (doc,
                       (BASE + timedelta(days=day)).strftime("%Y-%m-%d"),
                       ", ".join(who),
                       " ".join(rnd.sample(words, 8)),
                       " ".join(rnd.sample(words, 5)),
                       " ".join(rnd.sample(words, 5)),
                       " ".join(rnd.sample(words, 4)),
                       who[0])
                )
            files.append({
                "path": "프로젝트_A동_증축/%s/%s%s" % (phase_folder, doc, ext),
                "mtime": ts(day, rnd.randint(9, 19), rnd.randint(0, 59)),
                "size": len(text.encode("utf-8")) + (rnd.randint(20_000, 900_000) if ext in (".dwg", ".xlsx", ".jpg") else 0),
                "text": text,
            })
    files.sort(key=lambda f: f["mtime"])
    return files


# ────────────────────────────────────────────────────────────────────
def main():
    os.makedirs(OUT, exist_ok=True)
    sets = [
        ("photos", "내 사진 1년", "사진 %d장의 촬영 시간·장소·장면 태그", gen_photos()),
        ("notes", "노트 볼트", "마크다운 노트 %d장, 위키링크 연결", gen_notes()),
        ("work", "업무 프로젝트 폴더", "회의록·보고서·도면·메일 %d개", gen_work()),
    ]
    manifest = []
    for key, label, desc_tpl, files in sets:
        path = os.path.join(OUT, "%s.json" % key)
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"key": key, "label": label, "files": files}, f, ensure_ascii=False)
        manifest.append({
            "key": key,
            "label": label,
            "desc": desc_tpl % len(files),
            "count": len(files),
            "file": "%s.json" % key,
        })
        print("%-8s %4d개  %7.1f KB  %s" % (key, len(files), os.path.getsize(path) / 1024, path))
    with open(os.path.join(OUT, "_manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print("manifest ok")


if __name__ == "__main__":
    main()
