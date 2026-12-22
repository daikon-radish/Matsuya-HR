// The in-app guide (Help page). Each topic has English and Japanese text and, usually, a short silent video.
// [[Label]] in the text is a button or field name from the app: it is shown in bold, in the reader's language,
// using the same translation as the app itself (help.test.ts checks every label exists).
import { ja } from './ja';
import type { Role } from './types';

export type Audience = Role; // 'hr' | 'manager' | 'employee'
type Both = { en: string; ja: string };
type Lines = { en: string[]; ja: string[] };

export interface Topic {
  id: string;
  section: SectionId;
  /** Who needs this. HR can see every topic, to teach others. */
  roles: Audience[];
  title: Both;
  intro: Both;
  steps: Lines;
  tips?: Lines;
  /** Extra words people might search for (both languages). */
  words: string;
  /** Pages this topic is about, for "Help for this page". */
  pages?: string[];
  /** Video shape: 'wide' (computer) or 'phone'. None means text only. */
  video?: 'wide' | 'phone';
}

export type SectionId = 'start' | 'people' | 'roster' | 'hours' | 'leave' | 'payroll' | 'settings' | 'staff';

export const SECTIONS: { id: SectionId; title: Both }[] = [
  { id: 'start', title: { en: 'Getting started', ja: 'はじめに' } },
  { id: 'people', title: { en: 'Employees and logins', ja: '従業員とログイン' } },
  { id: 'roster', title: { en: 'Roster', ja: 'シフト表' } },
  { id: 'hours', title: { en: 'Clock-ins and timesheets', ja: '打刻と勤怠表' } },
  { id: 'leave', title: { en: 'Leave', ja: '休暇' } },
  { id: 'payroll', title: { en: 'Payroll', ja: '給与計算' } },
  { id: 'settings', title: { en: 'Settings', ja: '設定' } },
  { id: 'staff', title: { en: 'For staff (on your phone)', ja: 'スタッフ向け（スマホ）' } },
];

const ALL: Audience[] = ['hr', 'manager', 'employee'];
const DESK: Audience[] = ['hr', 'manager'];

export const TOPICS: Topic[] = [
  // ---------------- Getting started ----------------
  {
    id: 'sign-in',
    section: 'start',
    roles: ALL,
    video: 'phone',
    pages: ['/account/password'],
    title: { en: 'Sign in for the first time', ja: '初めてサインインする' },
    intro: { en: 'HR creates your login and gives you a temporary password.', ja: 'ログインはHRが作成し、仮パスワードを渡します。' },
    steps: {
      en: [
        'Open the app at daikon-radish.github.io/Matsuya-HR. On a phone, add it to your home screen so it opens like an app.',
        'Type your email and the temporary password, then press [[Sign in]].',
        'The first time, choose your own password (at least 8 characters) and press [[Save password]].',
      ],
      ja: [
        'daikon-radish.github.io/Matsuya-HR を開きます。スマホではホーム画面に追加すると、アプリのように開けます。',
        'メールアドレスと仮パスワードを入力し、[[Sign in]]を押します。',
        '初回は自分のパスワード（8文字以上）を決めて、[[Save password]]を押します。',
      ],
    },
    tips: {
      en: ['Forgot your password? Ask HR. They give you a new temporary password.', 'To change it later, open the menu and choose [[Change password]].'],
      ja: ['パスワードを忘れたらHRに連絡してください。新しい仮パスワードがもらえます。', 'あとで変えるときは、メニューの[[Change password]]から変更できます。'],
    },
    words: 'login log in password forgot reset first time account ログイン パスワード 忘れた 初回 アカウント',
  },
  {
    id: 'language',
    section: 'start',
    roles: ALL,
    title: { en: 'Switch between English and Japanese', ja: '英語と日本語を切り替える' },
    intro: { en: 'Every page can be shown in English or Japanese.', ja: 'すべてのページを英語か日本語で表示できます。' },
    steps: {
      en: ['Open the menu (on a phone, press [[Menu]] at the top).', 'At the bottom, press English or 日本語. The page reloads in that language.'],
      ja: ['メニューを開きます（スマホでは上の[[Menu]]を押します）。', '一番下の English か 日本語 を押すと、その言語で表示し直します。'],
    },
    tips: {
      en: ['Each phone or computer remembers its own choice.', 'Payslips and Excel files always stay in English.'],
      ja: ['選んだ言語は端末ごとに記憶されます。', '給与明細とExcelファイルは常に英語です。'],
    },
    words: 'language japanese english 日本語 英語 言語 切り替え translate',
  },
  {
    id: 'dashboard',
    section: 'start',
    roles: ['hr'],
    video: 'wide',
    pages: ['/hr'],
    title: { en: 'Your daily to-do list', ja: '毎日のやることリスト' },
    intro: { en: 'The [[Dashboard]] is the first page HR sees. It lists what needs doing.', ja: '[[Dashboard]]はHRが最初に見るページで、やるべきことが並びます。' },
    steps: {
      en: [
        'Under [[To do]] you see leave to approve, past shifts to confirm, employees with missing details and draft payroll.',
        'Below that: who is [[Working today]], who is [[On leave this week]] and the [[Upcoming public holidays]].',
        'Press the button beside a to-do item to go straight there.',
      ],
      ja: [
        '[[To do]]に、承認待ちの休暇、確認待ちのシフト、情報が足りない従業員、下書きの給与計算が表示されます。',
        'その下に[[Working today]]、[[On leave this week]]、[[Upcoming public holidays]]が表示されます。',
        'やることの各項目のボタンを押すと、そのページに移動します。',
      ],
    },
    words: 'home start overview today tasks ホーム 今日 一覧 タスク',
  },

  // ---------------- Employees ----------------
  {
    id: 'add-employee',
    section: 'people',
    roles: ['hr'],
    video: 'wide',
    pages: ['/hr/employees', '/hr/employees/new'],
    title: { en: 'Add a new employee', ja: '新しい従業員を追加する' },
    intro: { en: 'Add each person before they start, so they can be rostered and paid.', ja: '勤務開始前に登録すると、シフトと給与に反映できます。' },
    steps: {
      en: [
        'Open [[Employees]] and press [[Add employee]].',
        'Fill in the name, start date, [[Employment type]] and pay. Fields with * must be filled in.',
        'Add [[Date of birth]] and [[Residency]]: CPF depends on them.',
        'Press [[Create employee]]. Next, create their login (see “Give someone a login”).',
      ],
      ja: [
        '[[Employees]]を開き、[[Add employee]]を押します。',
        '氏名、入社日、[[Employment type]]、給与を入力します。* の項目は必須です。',
        'CPFの計算に必要なので、[[Date of birth]]と[[Residency]]も入力します。',
        '[[Create employee]]を押します。続けてログインを作成します（「ログインを作成する」参照）。',
      ],
    },
    tips: {
      en: [
        'For part-timers, fill in [[Contract hours per week]]. Their leave is pro-rated by it, and shows 0 if it is empty.',
        'Set [[Probation ends]] if their probation is not 3 months: annual leave starts from that date.',
        'For parents, set [[Childcare leave per year]] under Leave on the [[Details]] tab.',
        'When someone leaves, open them, set the [[Last day]] and untick [[Active (included in roster and payroll)]]. Do not delete them: their records stay.',
      ],
      ja: [
        'パートの人は[[Contract hours per week]]を入力してください。休暇はこの時間で按分され、空欄だと0日になります。',
        '試用期間が3か月でない場合は[[Probation ends]]を入力します。年次有給休暇はその日から使えます。',
        '子どもがいる人は、[[Details]]タブの休暇欄で[[Childcare leave per year]]を設定します。',
        '退職するときは、[[Last day]]を入力して[[Active (included in roster and payroll)]]のチェックを外します。記録が残るので削除はしないでください。',
      ],
    },
    words: 'new staff hire join onboard create person resign leaving quit 新人 入社 採用 登録 退職 辞める',
  },
  {
    id: 'create-login',
    section: 'people',
    roles: ['hr'],
    video: 'wide',
    title: { en: 'Give someone a login, or reset a password', ja: 'ログインを作成する・パスワードを再設定する' },
    intro: { en: 'A login lets staff see their shifts, apply for leave and get payslips. It also makes someone a restaurant manager.', ja: 'ログインがあると、スタッフはシフト確認・休暇申請・給与明細の確認ができます。店長の権限もここで設定します。' },
    steps: {
      en: [
        'Open [[Employees]], click the person, then the [[Login]] tab.',
        'Check the email and press [[Create login]].',
        'Give them the temporary password shown. They choose their own when they first sign in.',
        'For a restaurant manager, change [[Access]] to the restaurant manager option.',
      ],
      ja: [
        '[[Employees]]で本人をクリックし、[[Login]]タブを開きます。',
        'メールアドレスを確認して[[Create login]]を押します。',
        '表示された仮パスワードを本人に伝えます。初回サインイン時に本人が変更します。',
        '店長にする場合は、[[Access]]を店長に変更します。',
      ],
    },
    tips: {
      en: ['Forgot their password? Press [[Reset password]] on the same tab and give them the new temporary one.', 'The temporary password is shown only once. Copy it before leaving the page.'],
      ja: ['パスワードを忘れた場合は、同じタブの[[Reset password]]を押して新しい仮パスワードを伝えます。', '仮パスワードは一度しか表示されません。ページを離れる前に控えてください。'],
    },
    words: 'account password reset forgot manager access role permission sign in アカウント パスワード 再設定 店長 権限',
  },
  {
    id: 'employee-excel',
    section: 'people',
    roles: ['hr'],
    video: 'wide',
    title: { en: 'Add or update employees with Excel', ja: 'Excelで従業員を追加・更新する' },
    intro: { en: 'Useful when several people join at once, or many details change. Nobody is ever deleted.', ja: '何人も同時に入社するときや、多くの情報を変えるときに便利です。削除されることはありません。' },
    steps: {
      en: [
        'In [[Employees]], press [[Export to Excel]].',
        'To change someone, edit their row. To add someone, use an empty row at the bottom. Many columns have dropdowns.',
        'Save the file, then press [[Import from Excel]] and choose it.',
        'Check who will be added and every change (old → new), then press the button to save.',
      ],
      ja: [
        '[[Employees]]で[[Export to Excel]]を押します。',
        '変更は本人の行を直し、追加はシート下の空いている行に入力します。多くの列はプルダウンで選べます。',
        'ファイルを保存し、[[Import from Excel]]を押して選びます。',
        '追加される人と、すべての変更（変更前 → 変更後）を確認して、保存ボタンを押します。',
      ],
    },
    tips: {
      en: [
        'Export a fresh sheet each time. An old sheet still has old details, and importing it would change them back.',
        'An empty cell leaves what is in the app as it is. To clear a detail or rename someone, do it in the app.',
        'Someone left? Fill in Last day and set Active to No. Deleting their row does nothing.',
      ],
      ja: [
        '毎回新しく書き出したシートを使ってください。古いシートを取り込むと、古い内容に戻ってしまいます。',
        '空欄の項目はアプリの内容のまま変わりません。項目を消すときや名前を変えるときは、アプリで行ってください。',
        '退職した人は、Last day を入力して Active を No にします。行を削除しても何も変わりません。',
      ],
    },
    words: 'excel import export spreadsheet bulk upload update change edit details list xlsx エクセル 一括 取り込み 書き出し 更新 変更',
  },

  // ---------------- Roster ----------------
  {
    id: 'roster-add',
    section: 'roster',
    roles: DESK,
    video: 'wide',
    pages: ['/hr/roster'],
    title: { en: 'Add shifts to the roster', ja: 'シフトを追加する' },
    intro: { en: 'The [[Roster]] shows the week, one row per person.', ja: '[[Roster]]では1週間を、1人1行で表示します。' },
    steps: {
      en: [
        'Open [[Roster]]. Use [[Previous week]] and [[Next week]] to change week.',
        'Click an empty space in someone’s row on the right day.',
        'Set the start, end and [[Unpaid break (minutes)]]. To add it for several weeks, choose how many under [[Repeat weekly]].',
        'Press [[Save shift]]. Click a shift any time to change it or press [[Delete shift]].',
      ],
      ja: [
        '[[Roster]]を開きます。[[Previous week]]・[[Next week]]で週を切り替えます。',
        '本人の行の、該当する日の空いているところをクリックします。',
        '開始・終了と[[Unpaid break (minutes)]]を入力します。何週か続ける場合は[[Repeat weekly]]で週数を選びます。',
        '[[Save shift]]を押します。変更や[[Delete shift]]は、シフトをクリックして行います。',
      ],
    },
    tips: {
      en: ['People on approved leave are marked “on leave” that day.', '[[Export to Excel]] gives you the week to print or share.'],
      ja: ['承認済みの休暇がある日は「休暇」と表示されます。', '[[Export to Excel]]で、その週を印刷・共有できます。'],
    },
    words: 'schedule shift plan rota week new add timetable シフト 予定 勤務表 週',
  },
  {
    id: 'roster-copy',
    section: 'roster',
    roles: DESK,
    video: 'wide',
    pages: ['/hr/roster'],
    title: { en: 'Copy last week, or move a shift', ja: '先週をコピーする・シフトを移動する' },
    intro: { en: 'Most weeks look like the last one. Copy it, then change what is different.', ja: '多くの週は前の週と同じです。コピーしてから違うところだけ直します。' },
    steps: {
      en: [
        'Go to the new week and press [[Copy last week]]. Shifts already there are skipped.',
        'Made a mistake? Press [[Undo]] in the message that appears.',
        'To move a shift to another day or time, switch to [[Calendar]] and drag it.',
      ],
      ja: [
        '新しい週を開き、[[Copy last week]]を押します。すでにあるシフトはコピーされません。',
        '間違えたときは、表示されるメッセージの[[Undo]]を押します。',
        'シフトを別の日や時間に移すときは、[[Calendar]]に切り替えてドラッグします。',
      ],
    },
    words: 'copy duplicate repeat drag move change day previous week コピー 複製 移動 ドラッグ 先週',
  },

  // ---------------- Hours ----------------
  {
    id: 'clock-ins',
    section: 'hours',
    roles: DESK,
    video: 'wide',
    pages: ['/hr/timesheets/clock-ins'],
    title: { en: 'Upload the time clock file', ja: 'タイムレコーダーのファイルを取り込む' },
    intro: { en: 'Do this daily. The app pairs the punches and works out each person’s hours.', ja: '毎日行います。打刻を組み合わせて、各自の勤務時間を計算します。' },
    steps: {
      en: [
        'Export the file from the time clock. Do not change it.',
        'Open [[Daily clock-ins]] and press [[Upload clock-ins]].',
        'If a name shows [[Who is this?]], choose the employee. The app remembers it next time.',
        'Fix the days under [[Check these first]] (see the next topic), then press [[Add to timesheets]].',
      ],
      ja: [
        'タイムレコーダーからファイルを書き出します。中身は変更しないでください。',
        '[[Daily clock-ins]]を開き、[[Upload clock-ins]]を押します。',
        '[[Who is this?]]と表示された名前は、該当する従業員を選びます。次回からは自動で対応します。',
        '[[Check these first]]の日を直してから（次の項目参照）、[[Add to timesheets]]を押します。',
      ],
    },
    tips: {
      en: [
        'Your work is saved on this computer as you go. You can close the page and come back.',
        'Uploading the same days twice is safe: shifts are updated, not doubled.',
        'Someone new? Add them as an employee first.',
      ],
      ja: [
        '作業は自動でこのパソコンに保存されます。ページを閉じても続きからできます。',
        '同じ日を2回取り込んでも、二重にはならず更新されます。',
        '新しい人の場合は、先に従業員として登録してください。',
      ],
    },
    words: 'time clock punch card attendance upload file import excel xlsx clock in out daily 打刻 タイムカード 出勤 退勤 取り込み 勤怠',
  },
  {
    id: 'missing-punch',
    section: 'hours',
    roles: DESK,
    video: 'wide',
    pages: ['/hr/timesheets/clock-ins'],
    title: { en: 'Fix a missing punch', ja: '打刻漏れを直す' },
    intro: { en: 'If someone forgot to punch in or out, that day is flagged [[Missing]].', ja: '打刻を忘れた日は[[Missing]]と表示されます。' },
    steps: {
      en: [
        'Under each name you see the punches. The highlighted empty row is the missing one.',
        'Type the time in (check with the person or the roster). Start, end and break are worked out for you.',
        'A wrong punch? Press [[Take this punch out]]. A punch that never happened? Press [[+ Add a punch]].',
        'A very long day is flagged too. If it is right, tick [[These hours are right]].',
      ],
      ja: [
        '名前の下に打刻が並びます。色の付いた空欄が抜けている打刻です。',
        '時刻を入力します（本人やシフトで確認）。開始・終了・休憩は自動で計算されます。',
        '間違った打刻は[[Take this punch out]]、足りない打刻は[[+ Add a punch]]で直します。',
        'とても長い勤務も確認対象になります。正しければ[[These hours are right]]にチェックします。',
      ],
    },
    tips: {
      en: ['Two taps less than 2 minutes apart count as one.', 'A day runs until 5am, so a late close stays on the day it started.'],
      ja: ['2分以内の連続打刻は1回として扱います。', '1日は朝5時までなので、深夜の閉店作業はその日の勤務になります。'],
    },
    words: 'forgot punch missing odd wrong time fix correct clock in out flagged 打刻漏れ 忘れ 修正 間違い',
  },
  {
    id: 'timesheets',
    section: 'hours',
    roles: DESK,
    video: 'wide',
    pages: ['/hr/timesheets'],
    title: { en: 'Check and confirm hours in Timesheets', ja: '勤怠表で時間を確認・確定する' },
    intro: { en: '[[Timesheets]] hold the hours actually worked. Payroll uses them.', ja: '[[Timesheets]]には実際の勤務時間が入り、給与計算に使われます。' },
    steps: {
      en: [
        'Open [[Timesheets]]. [[To confirm]] lists past shifts nobody has checked yet.',
        'Press [[Confirm]] on one, or [[Confirm all as planned]] if they all went as rostered.',
        'Click a shift to change the [[Actual start]] and [[Actual end]], or mark it [[Absent / no-show]].',
        'Worked a shift that was not on the roster? Press [[Add hours]].',
      ],
      ja: [
        '[[Timesheets]]を開きます。[[To confirm]]に、まだ確認していない過去のシフトが並びます。',
        '1件ずつ[[Confirm]]を押すか、すべて予定どおりなら[[Confirm all as planned]]を押します。',
        'シフトをクリックすると[[Actual start]]・[[Actual end]]の変更や[[Absent / no-show]]の設定ができます。',
        'シフト表にない勤務があった場合は[[Add hours]]を押します。',
      ],
    },
    tips: {
      en: ['Until a shift is confirmed, payroll uses the planned hours.', '[[Hours per person]] shows each person’s total for the month.'],
      ja: ['確定するまでは、給与計算には予定の時間が使われます。', '[[Hours per person]]で各自の月の合計が見られます。'],
    },
    words: 'hours worked confirm actual absent no show attendance overtime timesheet 勤務時間 確定 欠勤 実績',
  },

  // ---------------- Leave ----------------
  {
    id: 'leave-approve',
    section: 'leave',
    roles: ['hr'],
    video: 'wide',
    pages: ['/hr/leave'],
    title: { en: 'Approve or reject leave', ja: '休暇を承認・却下する' },
    intro: { en: 'Staff apply in the app. The number beside [[Leave]] in the menu shows how many are waiting.', ja: 'スタッフはアプリから申請します。メニューの[[Leave]]の数字が承認待ちの件数です。' },
    steps: {
      en: [
        'Open [[Leave]]. Requests waiting for you are at the top.',
        'Check the dates, the days they have left and any certificate ([[View attachment]]).',
        'Press [[Approve]], or [[Reject]] and give a reason they will see.',
      ],
      ja: [
        '[[Leave]]を開きます。承認待ちの申請が上に並びます。',
        '日付、残り日数、診断書など（[[View attachment]]）を確認します。',
        '[[Approve]]を押すか、[[Reject]]を押して理由を入力します（本人に表示されます）。',
      ],
    },
    tips: {
      en: ['If they do not have enough days left, the app warns you. You can still [[Approve anyway]].', 'To cancel leave that was already approved, find it under [[All requests]] and press [[Cancel leave]].'],
      ja: ['残り日数が足りない場合は警告が出ます。それでも[[Approve anyway]]で承認できます。', '承認済みの休暇を取り消すには、[[All requests]]で探して[[Cancel leave]]を押します。'],
    },
    words: 'leave request approve reject pending holiday annual mc 休暇 申請 承認 却下 有給',
  },
  {
    id: 'leave-record',
    section: 'leave',
    roles: ['hr'],
    video: 'wide',
    pages: ['/hr/leave'],
    title: { en: 'Record leave or an MC for someone', ja: '代わりに休暇や病欠を登録する' },
    intro: { en: 'For leave that did not come through the app, e.g. an MC handed in on paper.', ja: '紙で出された診断書など、アプリ以外で受けた休暇の登録に使います。' },
    steps: {
      en: [
        'In [[Leave]], press [[Record leave]].',
        'Choose the employee, the [[Leave type]] and the dates. Tick [[Half day]] if needed.',
        'Attach the medical certificate if there is one.',
        'Keep [[Mark as approved]] ticked and press [[Save]].',
      ],
      ja: [
        '[[Leave]]で[[Record leave]]を押します。',
        '従業員、[[Leave type]]、日付を選びます。半日の場合は[[Half day]]にチェックします。',
        '診断書があれば添付します。',
        '[[Mark as approved]]にチェックしたまま[[Save]]を押します。',
      ],
    },
    tips: {
      en: ['Rest days and public holidays inside the dates are not counted as leave.'],
      ja: ['期間中の休日や祝日は休暇日数に数えません。'],
    },
    words: 'mc medical certificate sick record add leave on behalf paper 病欠 診断書 代理 登録 病気',
  },
  {
    id: 'leave-balance',
    section: 'leave',
    roles: ['hr'],
    video: 'wide',
    pages: ['/hr/leave', '/hr/employees'],
    title: { en: 'See and change leave balances', ja: '休暇の残り日数を確認・変更する' },
    intro: { en: 'Leave follows the Employee Handbook and is pro-rated automatically: someone who joins in December gets only a little.', ja: '休暇は就業規則に沿って自動で日割り計算されます。12月入社なら少しだけになります。' },
    steps: {
      en: [
        'In [[Leave]], open the [[Balances]] tab to see the days each person has left.',
        'Click a name. Their [[Leave entitlement]] tab shows how each number was worked out.',
        'To change a number, type it under [[Set by hand]]. Clear the box to go back to the calculated one.',
        'Press [[Save entitlement]].',
      ],
      ja: [
        '[[Leave]]の[[Balances]]タブで、各自の残り日数が見られます。',
        '名前をクリックすると、[[Leave entitlement]]タブに計算の内訳が表示されます。',
        '変えたい場合は[[Set by hand]]に数字を入力します。空にすると計算値に戻ります。',
        '[[Save entitlement]]を押します。',
      ],
    },
    tips: {
      en: [
        'Annual leave: 14 days, plus 1 for each year of service up to 20. Part-timers get a share based on their [[Contract hours per week]] (0 if it is empty).',
        'Up to 7 unused annual leave days carry into the next year and are used first. Carried days into 2027 must be typed in by hand, on the “Carried from” row.',
        'Childcare leave is set on each person’s [[Details]] tab.',
      ],
      ja: [
        '年次有給休暇は14日で、勤続1年ごとに1日増え、最大20日です。パートは[[Contract hours per week]]で按分します（空欄だと0日）。',
        '使わなかった年次有給休暇は最大7日まで翌年に繰り越し、先に使われます。2027年への繰越日数は「繰越」の行に手で入力してください。',
        '育児休暇の日数は、各自の[[Details]]タブで設定します。',
      ],
    },
    words: 'balance entitlement days left pro rate pro-rated carry forward carried annual sick childcare handbook 残り 日数 按分 日割り 繰越 就業規則 育児',
  },

  // ---------------- Payroll ----------------
  {
    id: 'payroll-run',
    section: 'payroll',
    roles: ['hr'],
    video: 'wide',
    pages: ['/hr/payroll'],
    title: { en: 'Run the monthly payroll', ja: '毎月の給与計算をする' },
    intro: { en: 'The app works out pay, CPF, OT and leave from the timesheets and leave records.', ja: '勤怠表と休暇の記録から、給与・CPF・残業・休暇を計算します。' },
    steps: {
      en: [
        'Check that the month’s timesheets are confirmed first.',
        'Open [[Payroll]], pick the month under [[Open payroll for]] and press [[Open]].',
        'Press [[Create draft payroll]]. Everyone’s payslip is worked out.',
        'Look at [[Check before finalising]] and click each person listed there.',
      ],
      ja: [
        '先にその月の勤怠表が確定しているか確認します。',
        '[[Payroll]]を開き、[[Open payroll for]]で月を選んで[[Open]]を押します。',
        '[[Create draft payroll]]を押すと、全員分の給与明細が計算されます。',
        '[[Check before finalising]]に表示された人を、1人ずつクリックして確認します。',
      ],
    },
    tips: {
      en: [
        'Changed timesheets or leave afterwards? Press [[Recalculate]]. Your own changes to payslips are kept.',
        'Compare the CPF totals with CPF EZPay before you finalise.',
      ],
      ja: ['あとで勤怠や休暇を直した場合は[[Recalculate]]を押します。手で直した内容は残ります。', '確定する前に、CPFの合計をCPF EZPayと照らし合わせてください。'],
    },
    words: 'salary pay wages cpf month payroll draft calculate 給与 給料 計算 月 下書き',
  },
  {
    id: 'payslip-adjust',
    section: 'payroll',
    roles: ['hr'],
    video: 'wide',
    pages: ['/hr/payroll'],
    title: { en: 'Add overtime, a bonus or a deduction', ja: '残業・賞与・控除を追加する' },
    intro: { en: 'Overtime is entered by hand on each payslip. The payslip shows what the timesheets suggest.', ja: '残業時間は給与明細ごとに手で入力します。勤怠表からの目安も表示されます。' },
    steps: {
      en: [
        'In the draft payroll, click the person’s row.',
        'Type the [[OT hours]]. The suggestion from the timesheets is shown beside it.',
        'Press [[+ Add earning]] for a bonus, allowance or claim, or [[+ Add deduction]] for e.g. a salary advance.',
        'Press [[Save payslip]]. CPF and net pay update straight away.',
      ],
      ja: [
        '下書きの給与計算で、本人の行をクリックします。',
        '[[OT hours]]を入力します。勤怠表からの目安が横に表示されます。',
        '賞与・手当・経費精算は[[+ Add earning]]、前払いなどは[[+ Add deduction]]で追加します。',
        '[[Save payslip]]を押すと、CPFと手取りがすぐに計算し直されます。',
      ],
    },
    tips: {
      en: ['For each earning choose Ordinary (regular pay), Additional (bonuses) or No CPF (expense claims).'],
      ja: ['追加する支給は、通常（毎月の給与）、追加（賞与など）、CPFなし（経費精算）から選びます。'],
    },
    words: 'ot overtime bonus allowance claim deduction advance adjust payslip extra 残業 賞与 ボーナス 手当 控除 精算',
  },
  {
    id: 'payroll-finalise',
    section: 'payroll',
    roles: ['hr'],
    video: 'wide',
    pages: ['/hr/payroll'],
    title: { en: 'Finalise and print payslips', ja: '確定して給与明細を印刷する' },
    intro: { en: 'Finalising lets every employee see their payslip in the app.', ja: '確定すると、従業員がアプリで自分の給与明細を見られるようになります。' },
    steps: {
      en: [
        'When everything is checked, press [[Finalise]].',
        'Press [[Print all payslips]] to print them or save them as one PDF.',
        '[[Export to Excel]] gives the month’s figures for accounts.',
      ],
      ja: [
        'すべて確認できたら[[Finalise]]を押します。',
        '[[Print all payslips]]で、全員分を印刷するか1つのPDFに保存できます。',
        '[[Export to Excel]]で、その月の数字を経理用に書き出せます。',
      ],
    },
    tips: {
      en: ['Found a mistake after finalising? Press [[Reopen]], fix it and finalise again.', 'Started a month by mistake? Press [[Delete this draft]]. Timesheets and leave are not affected.'],
      ja: ['確定後に間違いに気づいたら、[[Reopen]]して直し、もう一度確定します。', '間違えて作った月は[[Delete this draft]]で削除できます。勤怠表や休暇には影響しません。'],
    },
    words: 'finalise finalize print pdf payslip release publish reopen undo 確定 印刷 明細 PDF 取り消し',
  },

  // ---------------- Settings ----------------
  {
    id: 'holidays',
    section: 'settings',
    roles: ['hr'],
    video: 'wide',
    pages: ['/hr/settings'],
    title: { en: 'Public holidays and company details', ja: '祝日と会社情報' },
    intro: { en: 'Public holidays change the pay rate and leave counting, so add each year’s dates.', ja: '祝日は給与と休暇の計算に影響するので、毎年の日付を登録してください。' },
    steps: {
      en: [
        'Open [[Settings]] and go to [[Public holidays]].',
        'Pick the date, type the name and press [[Add]].',
        'The company name, UEN and address under [[Company (shown on payslips)]] appear on every payslip.',
      ],
      ja: [
        '[[Settings]]を開き、[[Public holidays]]に進みます。',
        '日付を選び、名前を入力して[[Add]]を押します。',
        '[[Company (shown on payslips)]]の会社名・UEN・住所は、すべての給与明細に載ります。',
      ],
    },
    tips: {
      en: ['[[Payroll rules]] hold the overtime limits and pay day. [[Leave types]] lists every kind of leave.'],
      ja: ['[[Payroll rules]]には残業の基準と支給日、[[Leave types]]には休暇の種類があります。'],
    },
    words: 'public holiday ph company uen address settings leave types overtime rules 祝日 会社 住所 設定',
  },
  {
    id: 'backup',
    section: 'settings',
    roles: ['hr'],
    pages: ['/hr/settings'],
    title: { en: 'Download a backup every month', ja: '毎月バックアップを取る' },
    intro: { en: 'One Excel file with everything in the app. Keep it somewhere safe: it has personal and pay details.', ja: 'アプリの全データが入ったExcelファイルです。個人情報と給与が含まれるので、安全な場所に保管してください。' },
    steps: {
      en: ['Open [[Settings]].', 'Press [[Download full backup]].', 'Save the file somewhere only HR can open.'],
      ja: ['[[Settings]]を開きます。', '[[Download full backup]]を押します。', 'HRだけが開ける場所に保存します。'],
    },
    words: 'backup export save download copy data safe バックアップ 保存 データ',
  },

  // ---------------- Staff ----------------
  {
    id: 'my-shifts',
    section: 'staff',
    roles: ALL,
    video: 'phone',
    pages: ['/me', '/me/shifts'],
    title: { en: 'See your shifts', ja: '自分のシフトを見る' },
    intro: { en: 'Your shifts are set by your manager.', ja: 'シフトは店長が決めます。' },
    steps: {
      en: ['Open [[My shifts]]. Today’s shift is at the top, then the rest of the month.', 'Can no longer work some days? Update [[My availability]] and tell your manager.'],
      ja: ['[[My shifts]]を開きます。今日のシフトが一番上に、続いて今月の残りが表示されます。', '働けない日ができたら、[[My availability]]を更新して店長に伝えてください。'],
    },
    words: 'my shift schedule roster when work today week シフト 予定 勤務日',
  },
  {
    id: 'my-availability',
    section: 'staff',
    roles: ALL,
    video: 'phone',
    pages: ['/me/availability'],
    title: { en: 'Tell HR when you can work', ja: '働ける日を伝える' },
    intro: { en: 'Your manager sees this when planning the roster.', ja: '店長がシフトを作るときに参考にします。' },
    steps: {
      en: [
        'Open [[My availability]].',
        'Under [[Usual weekly availability]], set the hours you can work each day, then press [[Save weekly availability]].',
        'For one-off changes (exams, a trip), use [[Specific dates]]: pick the date, choose [[Not available]] and press [[Add]].',
      ],
      ja: [
        '[[My availability]]を開きます。',
        '[[Usual weekly availability]]で曜日ごとに働ける時間を設定し、[[Save weekly availability]]を押します。',
        '試験や旅行など一時的な変更は[[Specific dates]]で、日付を選んで[[Not available]]にし、[[Add]]を押します。',
      ],
    },
    words: 'availability available free days exam holiday trip cannot work 都合 希望 働ける 空き 試験 旅行',
  },
  {
    id: 'my-leave',
    section: 'staff',
    roles: ALL,
    video: 'phone',
    pages: ['/me/leave'],
    title: { en: 'Apply for leave or send your MC', ja: '休暇を申請する・診断書を送る' },
    intro: { en: 'HR approves it in the app and you see the answer here.', ja: 'HRがアプリで承認し、結果はここで確認できます。' },
    steps: {
      en: [
        'Open [[My leave]]. You see how many days you have left.',
        'Press [[Apply for leave]]. Choose the [[Leave type]] and dates.',
        'Sick? Take a photo of your MC and attach it.',
        'Press [[Submit request]]. It shows as pending until HR answers.',
      ],
      ja: [
        '[[My leave]]を開くと、残りの日数が表示されます。',
        '[[Apply for leave]]を押し、[[Leave type]]と日付を選びます。',
        '病欠の場合は、診断書を撮影して添付します。',
        '[[Submit request]]を押します。HRが返答するまで「承認待ち」と表示されます。',
      ],
    },
    tips: {
      en: ['Changed your mind? Press [[Cancel request]] while it is still pending.', 'Annual leave can be used once your probation ends.'],
      ja: ['取り消すときは、承認待ちの間に[[Cancel request]]を押します。', '年次有給休暇は試用期間が終わってから使えます。'],
    },
    words: 'apply leave mc sick medical certificate holiday annual day off request 休暇 申請 病欠 診断書 有給 休み',
  },
  {
    id: 'my-payslips',
    section: 'staff',
    roles: ALL,
    video: 'phone',
    pages: ['/me/payslips'],
    title: { en: 'View or save your payslip', ja: '給与明細を見る・保存する' },
    intro: { en: 'Payslips appear here once HR finalises the month’s payroll.', ja: 'HRがその月の給与を確定すると、ここに表示されます。' },
    steps: {
      en: ['Open [[My payslips]].', 'Press [[View / PDF]] on the month you want.', 'Press [[Print / Save as PDF]] to keep a copy.'],
      ja: ['[[My payslips]]を開きます。', '見たい月の[[View / PDF]]を押します。', '[[Print / Save as PDF]]で保存できます。'],
    },
    words: 'payslip salary pay slip pdf download cpf month 給与明細 給料 明細 PDF',
  },
];

/** Who can see a topic: HR sees everything; others see their own. */
export const forRole = (role: Audience) => TOPICS.filter((x) => role === 'hr' || x.roles.includes(role));

export const LABEL = /\[\[(.+?)\]\]/g;

const fold = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[\s\u3000]+/g, ' ');

/** Search in both languages, so a Japanese reader can type an English word (or the other way round). */
export function search(topics: Topic[], query: string): Topic[] {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return topics;
  const scored = topics.map((topic) => {
    const title = fold(`${topic.title.en} ${topic.title.ja}`);
    const body = fold(
      [topic.intro.en, topic.intro.ja, ...topic.steps.en, ...topic.steps.ja, ...(topic.tips?.en ?? []), ...(topic.tips?.ja ?? []), topic.words].join(' ').replace(LABEL, (_, k: string) => `${k} ${(ja as Record<string, string>)[k] ?? ''}`),
    );
    let score = 0;
    for (const w of words) {
      if (title.includes(w)) score += 3;
      else if (body.includes(w)) score += 1;
      else return { topic, score: 0 };
    }
    return { topic, score };
  });
  return scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).map((x) => x.topic);
}

/** The topics for the page someone came from. */
export const forPage = (topics: Topic[], path: string) => topics.filter((x) => x.pages?.some((p) => (p === path ? true : p !== '/hr' && p !== '/me' && path.startsWith(p + '/'))));
