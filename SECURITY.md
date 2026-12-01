# Security Policy — Many Tabs

**English** | [日本語は後半](#日本語)

## Reporting a vulnerability

Please report security issues privately, not through public Issues: open this
repository's **Security** tab on GitHub and choose **Report a vulnerability**
(GitHub private vulnerability reporting). Public Issues are visible to everyone,
so an unfixed problem posted there can be exploited before a fix ships.

A useful report includes:

- the extension version (shown on `chrome://extensions`) and the Chrome version
- the steps to reproduce
- what an attacker can do or learn, as far as you observed it

## Supported versions

Only the latest version on the `main` branch receives security fixes.

## Known limitations

- **Clicks on a hidden rail.** The rail sits on top of the page. A malicious
  page can hide the rail with its own CSS and lure you into clicking where the
  rail is. Such a click can mainly switch to or close a tab in the same window,
  open a new tab, pin, mute or otherwise act on a tab, or change the rail
  settings (position, display mode, auto-expand, language). The icons on the
  collapsed band, the × that appears when you hover an icon, the + button and
  the gear can be clicked without opening the rail. The rows and the "⋯" menu
  of an open rail can be clicked however the rail was opened (auto-expand, the
  handle, or the settings menu). Synthetic mouse events from page scripts do
  not open the rail, and right after the rail opens, clicks on a row or its ×
  are ignored. This is not blocked further, because the remaining options would
  slow down tab switching from the band or make legitimate clicks fail. A
  closed tab can be restored with Chrome's "Reopen closed tab"
  (`Ctrl+Shift+T`). See the README section on security and privacy.

## Response

Many Tabs is a personal project maintained on a best-effort basis. There is no
guaranteed response time; reports are acknowledged as soon as possible, and the
fix is noted in `CHANGELOG.md` once released.

---

## 日本語

## 脆弱性の報告

セキュリティ上の問題は、公開の Issues ではなく非公開で報告してください。
GitHub のこのリポジトリの **Security** タブを開き、**Report a vulnerability**
を選びます（GitHub の非公開の脆弱性報告）。公開の Issues は誰でも読めるため、
直す前の問題を書くと、修正が出る前に悪用されるおそれがあります。

報告に含めてほしいこと:

- 拡張の版（`chrome://extensions` に表示）と Chrome の版
- 再現の手順
- 攻撃する側に何ができるか・何が分かるか（確かめた範囲で）

## 修正の対象

修正するのは `main` ブランチの最新版だけです。

## 分かっている制約

- **見えなくしたレールへのクリック:** レールはページの上に重なっています。
  悪意のあるページがページの CSS でレールを見えなくし、その位置へのクリックを
  誘うと、主に、同じウィンドウのタブの切り替え・タブを閉じること・新しい
  タブを開くこと・タブの固定やミュートなどの操作・レールの設定（位置・
  畳み方・自動展開・言語）の変更が起きる場合があります。畳んだ帯のアイコン、
  アイコンに重ねると出る ×、＋、歯車は、レールを開かなくても押せます。
  開いたレールの行と「⋯」のメニューは、自動展開・ツマミ・設定メニューの
  どれで開いたときも押せます。ページのスクリプトが作った偽のマウス操作では
  レールは開かず、開いた直後は行の切り替えと × のクリックを受けません。
  残る道を塞ぐ案は、帯からのタブ
  切り替えを遅くするか、正しいクリックを効かなくするため、採っていません。
  閉じたタブは Chrome の「閉じたタブを開く」（`Ctrl+Shift+T`）で戻せます。
  README の「セキュリティ / プライバシー」も参照してください。

## 対応

Many Tabs は個人のプロジェクトで、できる範囲で対応します。返答までの時間は
約束できませんが、届いた報告にはできるだけ早く返信し、修正を出したときは
`CHANGELOG.md` に記載します。
