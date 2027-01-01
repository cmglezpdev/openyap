# Changelog

## [0.10.1](https://github.com/cmglezpdev/openyap/compare/v0.10.0...v0.10.1) (2027-01-01)


### Bug Fixes

* **dictation:** deliver the text when the clipboard is empty ([#176](https://github.com/cmglezpdev/openyap/issues/176)) ([02a3912](https://github.com/cmglezpdev/openyap/commit/02a3912e0e03aac1ba2d4d86ba5a2315ad5f4ccd))

## [0.10.0](https://github.com/cmglezpdev/openyap/compare/v0.9.2...v0.10.0) (2027-01-01)


### Features

* **dictation:** pass the dictionary to the transcription model ([#170](https://github.com/cmglezpdev/openyap/issues/170)) ([4702ce3](https://github.com/cmglezpdev/openyap/commit/4702ce30afc36d5feebd2f66550e38e970c13e02))
* **history:** delete recordings after a retention period ([#165](https://github.com/cmglezpdev/openyap/issues/165)) ([fcb67f3](https://github.com/cmglezpdev/openyap/commit/fcb67f3b2e4cfd2e7517d771852dd757ffe71b26))
* **history:** keep the audio of cancelled dictations ([#171](https://github.com/cmglezpdev/openyap/issues/171)) ([35b0e99](https://github.com/cmglezpdev/openyap/commit/35b0e9962dc8458ea6239caaf44491ae503fd18a))
* **models:** send recordings to speech models as Ogg ([#172](https://github.com/cmglezpdev/openyap/issues/172)) ([7d7002a](https://github.com/cmglezpdev/openyap/commit/7d7002ad964c393b266b9edb50c6cd9abf31f925))
* **settings:** choose the input microphone ([#166](https://github.com/cmglezpdev/openyap/issues/166)) ([5d0c44a](https://github.com/cmglezpdev/openyap/commit/5d0c44a5c69b4b5248bfa3f36ae92c25c0b7cdf2))


### Bug Fixes

* **about:** show the current year in the copyright line ([#168](https://github.com/cmglezpdev/openyap/issues/168)) ([cc72e2d](https://github.com/cmglezpdev/openyap/commit/cc72e2d609572a559bbbe5c0106613208ea20d16))
* **models:** let people choose real-time models that also take recordings ([#173](https://github.com/cmglezpdev/openyap/issues/173)) ([de48f0b](https://github.com/cmglezpdev/openyap/commit/de48f0bdff9e11727bf988709b48d308fb78b280))

## [0.9.2](https://github.com/cmglezpdev/openyap/compare/v0.9.1...v0.9.2) (2026-12-28)


### Performance Improvements

* **test:** remove redundant tests and cut CI wall time ([#162](https://github.com/cmglezpdev/openyap/issues/162)) ([c36e33f](https://github.com/cmglezpdev/openyap/commit/c36e33fa089a7c421771c3510770cec0b28b09e1))

## [0.9.1](https://github.com/cmglezpdev/openyap/compare/v0.9.0...v0.9.1) (2026-12-27)


### Bug Fixes

* **providers:** record what a BYOK request through the gateway costs ([#150](https://github.com/cmglezpdev/openyap/issues/150)) ([bff0abc](https://github.com/cmglezpdev/openyap/commit/bff0abc6634d47d3a15f5d20e8327d212d31f546))


### Code Refactoring

* **agents:** move shadcn-audit project facts into notes for the global skill ([#152](https://github.com/cmglezpdev/openyap/issues/152)) ([0a70ac7](https://github.com/cmglezpdev/openyap/commit/0a70ac7d6abca058756838cde8466d397edbcebb))
* **settings:** open project rules with Collapsible ([#155](https://github.com/cmglezpdev/openyap/issues/155)) ([7d4af72](https://github.com/cmglezpdev/openyap/commit/7d4af72820adf27e3b0a2da86fbc266cd2a27b11))

## [0.9.0](https://github.com/cmglezpdev/openyap/compare/v0.8.3...v0.9.0) (2026-12-18)


### Features

* **app:** keep a local log of errors, crashes and dictations ([#147](https://github.com/cmglezpdev/openyap/issues/147)) ([7c0caf8](https://github.com/cmglezpdev/openyap/commit/7c0caf8746192b88c8cbc3fb5831a1053c42aa7c))
* **hotkeys:** open Dictionary from the tray and a shortcut ([#149](https://github.com/cmglezpdev/openyap/issues/149)) ([18a7f61](https://github.com/cmglezpdev/openyap/commit/18a7f6100a2ff129f06f8571a9944be098c14fb3))
* **updates:** show the notes of every release since the installed version ([#142](https://github.com/cmglezpdev/openyap/issues/142)) ([493459c](https://github.com/cmglezpdev/openyap/commit/493459c90f705b8ae6c869b312577853756f14f3))


### Code Refactoring

* **format:** format every date and number with one locale ([#143](https://github.com/cmglezpdev/openyap/issues/143)) ([48508ff](https://github.com/cmglezpdev/openyap/commit/48508ff5dd1ab07f37146be366ca85cf9fa75793))

## [0.8.3](https://github.com/cmglezpdev/openyap/compare/v0.8.2...v0.8.3) (2026-12-17)


### Bug Fixes

* **capture:** recover dictation after the pill page crashes ([#121](https://github.com/cmglezpdev/openyap/issues/121)) ([46171dd](https://github.com/cmglezpdev/openyap/commit/46171dd8df08c058b4754bad4a27a84b9c53edba))
* **deps:** upgrade zod to 4.6.7 ([#126](https://github.com/cmglezpdev/openyap/issues/126)) ([a1b9872](https://github.com/cmglezpdev/openyap/commit/a1b9872a4fc54d27e0fa0465308c751250980ef0))
* **dictation:** keep a dictation when its recording cannot be saved ([#119](https://github.com/cmglezpdev/openyap/issues/119)) ([c71acfb](https://github.com/cmglezpdev/openyap/commit/c71acfb9dcd24c868b5180c872c783c601744a1b))
* **dictation:** keep a recording when the capture fails during the save ([#124](https://github.com/cmglezpdev/openyap/issues/124)) ([416471e](https://github.com/cmglezpdev/openyap/commit/416471eac0161d0113b7b20fe59677c4f8666b77))
* **updates:** end a stalled update check or download with a retryable error ([#122](https://github.com/cmglezpdev/openyap/issues/122)) ([083e8a4](https://github.com/cmglezpdev/openyap/commit/083e8a4fbd767809f0107bfa31f49d2233707120))

## [0.8.2](https://github.com/cmglezpdev/openyap/compare/v0.8.1...v0.8.2) (2026-12-17)


### Bug Fixes

* **analytics:** make a range filter match the value its label shows ([#133](https://github.com/cmglezpdev/openyap/issues/133)) ([50fff72](https://github.com/cmglezpdev/openyap/commit/50fff72d451993c3e45ebe18e6804854f3ae6bcf))
* **app:** show an error and quit when startup fails ([#127](https://github.com/cmglezpdev/openyap/issues/127)) ([265be2d](https://github.com/cmglezpdev/openyap/commit/265be2d59301587b9beb45b27eddab9cdcc54feb))
* **deliverer:** restore the user's clipboard after an unread paste ([#125](https://github.com/cmglezpdev/openyap/issues/125)) ([c3145e6](https://github.com/cmglezpdev/openyap/commit/c3145e6322e3eea6201702f73a9e25d71392fa3d))
* **history:** show the Raw diff for long dictations ([#135](https://github.com/cmglezpdev/openyap/issues/135)) ([f7b8270](https://github.com/cmglezpdev/openyap/commit/f7b82702bb1d597cff93bdfe8d2d302aeaffb7b8))
* **install:** refuse an app not signed with OpenYap's certificate ([#118](https://github.com/cmglezpdev/openyap/issues/118)) ([6a782e7](https://github.com/cmglezpdev/openyap/commit/6a782e77b9b6b7503d3b07d5d2c29d8851add1b7))
* **onboarding:** keep the pages after the speech model or key is removed ([#120](https://github.com/cmglezpdev/openyap/issues/120)) ([221f5fa](https://github.com/cmglezpdev/openyap/commit/221f5fa98e6136b9151e915c9f8138272f7262b1))
* **pill:** place the pill again when a display changes ([#134](https://github.com/cmglezpdev/openyap/issues/134)) ([e3a95ff](https://github.com/cmglezpdev/openyap/commit/e3a95ff3d77b7ac19995a59d1b2bf2428e404cbd))
* **pill:** start a drag from where the window sits ([#132](https://github.com/cmglezpdev/openyap/issues/132)) ([717bbbc](https://github.com/cmglezpdev/openyap/commit/717bbbcd1633b7f4e530cb843d373d682394f514))
* **platform:** keep a copy made while the clipboard is restored ([#129](https://github.com/cmglezpdev/openyap/issues/129)) ([b19175b](https://github.com/cmglezpdev/openyap/commit/b19175b626b268226ce13e1c50cecc800a162501))
* **platform:** never paste a dictation twice after a helper crash ([#128](https://github.com/cmglezpdev/openyap/issues/128)) ([7061752](https://github.com/cmglezpdev/openyap/commit/7061752962913c97b3cfc767f1293f89644be4e8))
* **projects:** match a project rule's bundle ID without letter case ([#130](https://github.com/cmglezpdev/openyap/issues/130)) ([29ea663](https://github.com/cmglezpdev/openyap/commit/29ea6630f4b263eec58063a2821da63fd7abd62a))
* **secrets:** set a damaged secrets file aside and start with no keys ([#117](https://github.com/cmglezpdev/openyap/issues/117)) ([7308ba3](https://github.com/cmglezpdev/openyap/commit/7308ba3468ebe9b5ef974925c6f831ea05a4baab))
* **settings:** keep sharing off and the file safe when settings cannot be read ([#116](https://github.com/cmglezpdev/openyap/issues/116)) ([30fb74d](https://github.com/cmglezpdev/openyap/commit/30fb74d4cde8c97c5148ed5aa18be5d989c1cd71))
* **storage:** recognise a damaged usage page at open ([#136](https://github.com/cmglezpdev/openyap/issues/136)) ([9e7108e](https://github.com/cmglezpdev/openyap/commit/9e7108eaa0ba51c8cbaae4c5ec5447376743bb14))
* **telemetry:** send a fixed label for models of user-run servers ([#115](https://github.com/cmglezpdev/openyap/issues/115)) ([388e4fa](https://github.com/cmglezpdev/openyap/commit/388e4fa2c2af149c3c892e2ec7bc4ff33e94d6ca))
* **updates:** refuse an update that is an older version ([#131](https://github.com/cmglezpdev/openyap/issues/131)) ([d779697](https://github.com/cmglezpdev/openyap/commit/d7796974aa535d4927471ed3f120badf73018139))

## [0.8.1](https://github.com/cmglezpdev/openyap/compare/v0.8.0...v0.8.1) (2026-12-15)


### Bug Fixes

* **dictionary:** restore undone words and fix shift-click ranges ([#113](https://github.com/cmglezpdev/openyap/issues/113)) ([ea230ad](https://github.com/cmglezpdev/openyap/commit/ea230ade8c67a5291add9ac3bdb96413cf23eccb))


### Performance Improvements

* **history:** skip the search scan and full row loads on a refresh ([#110](https://github.com/cmglezpdev/openyap/issues/110)) ([a0b8c40](https://github.com/cmglezpdev/openyap/commit/a0b8c4083d384b35c6f3ac04a5476f9140448a76))
* **main-window:** destroy the dashboard window on close ([#109](https://github.com/cmglezpdev/openyap/issues/109)) ([247b044](https://github.com/cmglezpdev/openyap/commit/247b0445c7e9116ce9fe08e2dfcf954ce864a988))
* **pill:** redraw the notch tape only when a sample is added ([#111](https://github.com/cmglezpdev/openyap/issues/111)) ([cead849](https://github.com/cmglezpdev/openyap/commit/cead849c4abf2e1dd22fb21c72b3d056aa654c4d))
* **usage:** send usage changes as changed rows ([#112](https://github.com/cmglezpdev/openyap/issues/112)) ([7198a56](https://github.com/cmglezpdev/openyap/commit/7198a56639b6ed86ea6565d9b10b6aa972372293))

## [0.8.0](https://github.com/cmglezpdev/openyap/compare/v0.7.1...v0.8.0) (2026-12-08)


### Features

* **pill:** show session dots below the notch island ([#106](https://github.com/cmglezpdev/openyap/issues/106)) ([6126ac3](https://github.com/cmglezpdev/openyap/commit/6126ac3cfee72e1995d1dc15134ac5fcd09f8e5b))
* **providers:** add OpenRouter as a hosted provider ([#98](https://github.com/cmglezpdev/openyap/issues/98)) ([ad47969](https://github.com/cmglezpdev/openyap/commit/ad47969ff3930f5fa93ad64025adc47fe3f80d98))


### Bug Fixes

* **pill:** center the working dots on the text and dip them down ([#102](https://github.com/cmglezpdev/openyap/issues/102)) ([8851a64](https://github.com/cmglezpdev/openyap/commit/8851a64d21c61aeea1cf6639bc9b7b5f22f927cd))
* **pill:** draw nothing while the notch island is idle ([#103](https://github.com/cmglezpdev/openyap/issues/103)) ([06fc671](https://github.com/cmglezpdev/openyap/commit/06fc6718b49380a0af0efaa077bbf7ef5c1433ce))


### Code Refactoring

* **main:** organize providers, settings and shared helpers by domain ([#105](https://github.com/cmglezpdev/openyap/issues/105)) ([7544569](https://github.com/cmglezpdev/openyap/commit/7544569affacab0545d049a27bcd1b7539b0cdd9))

## [0.7.1](https://github.com/cmglezpdev/openyap/compare/v0.7.0...v0.7.1) (2026-12-07)


### Bug Fixes

* **pill:** show compact numbers and let the summary widen the notch ([#96](https://github.com/cmglezpdev/openyap/issues/96)) ([ff59f33](https://github.com/cmglezpdev/openyap/commit/ff59f33b407c4503bd2e40e50a9576af5abb98fb))
* **pill:** split the notch summary across both wings ([#95](https://github.com/cmglezpdev/openyap/issues/95)) ([afe475d](https://github.com/cmglezpdev/openyap/commit/afe475d842d36f14a8cf903e187bc9d58b98ff00))

## [0.7.0](https://github.com/cmglezpdev/openyap/compare/v0.6.0...v0.7.0) (2026-12-06)


### Features

* **dictionary:** drag a word into another section ([#84](https://github.com/cmglezpdev/openyap/issues/84)) ([d491386](https://github.com/cmglezpdev/openyap/commit/d49138685ead83092ae0e533deb180ad7307ca51))
* **dictionary:** group words into sections ([#91](https://github.com/cmglezpdev/openyap/issues/91)) ([7751ebc](https://github.com/cmglezpdev/openyap/commit/7751ebc6cd39a3c3bdf939e953afbcd1707aff6d))
* **dictionary:** move a deleted section's words to General ([#85](https://github.com/cmglezpdev/openyap/issues/85)) ([bc90617](https://github.com/cmglezpdev/openyap/commit/bc90617937d67dcba3a8cfcdb1a32d940942107f))
* **dictionary:** reorder sections by dragging their headers ([#86](https://github.com/cmglezpdev/openyap/issues/86)) ([91d9944](https://github.com/cmglezpdev/openyap/commit/91d9944586aac9481162cf22cb0836d7e2658312))
* **dictionary:** select words by drawing a box ([#87](https://github.com/cmglezpdev/openyap/issues/87)) ([4777dc9](https://github.com/cmglezpdev/openyap/commit/4777dc936fd7b1ba47cb8ce26213cdc298d84424))

## [0.6.0](https://github.com/cmglezpdev/openyap/compare/v0.5.0...v0.6.0) (2026-12-06)


### Features

* **pill:** add a Notch position that merges the pill with the top of the screen ([#78](https://github.com/cmglezpdev/openyap/issues/78)) ([28eb424](https://github.com/cmglezpdev/openyap/commit/28eb4249a3addba35a3a386acfad59ea3e30a4fd))
* **pill:** show words, time and cost in the notch after a paste ([#81](https://github.com/cmglezpdev/openyap/issues/81)) ([41bef90](https://github.com/cmglezpdev/openyap/commit/41bef90c75fb279222f25dc6c20854c404a3f9ec))

## [0.5.0](https://github.com/cmglezpdev/openyap/compare/v0.4.1...v0.5.0) (2026-12-06)


### Features

* **hotkeys:** add optional shortcuts that open History, Analytics and Settings ([#77](https://github.com/cmglezpdev/openyap/issues/77)) ([dc666f2](https://github.com/cmglezpdev/openyap/commit/dc666f213471bec6605575b1ebd10f83494eaef4))

## [0.4.1](https://github.com/cmglezpdev/openyap/compare/v0.4.0...v0.4.1) (2026-12-05)


### Code Refactoring

* **main:** group files by feature and split the app request handlers ([#75](https://github.com/cmglezpdev/openyap/issues/75)) ([acdb5dc](https://github.com/cmglezpdev/openyap/commit/acdb5dccc5c40b60813c3337395000ad249766be))

## [0.4.0](https://github.com/cmglezpdev/openyap/compare/v0.3.2...v0.4.0) (2026-12-05)


### Features

* **about:** add an About page that opens from Settings, the tray and the app menu ([#72](https://github.com/cmglezpdev/openyap/issues/72)) ([d93e233](https://github.com/cmglezpdev/openyap/commit/d93e23304ce4ce3002be83551bcdde24bf7242a6))
* **hotkeys:** paste the last dictation with a hotkey ([#68](https://github.com/cmglezpdev/openyap/issues/68)) ([acdab94](https://github.com/cmglezpdev/openyap/commit/acdab9484a3f70f154214e542d66e3f56dc38de7))

## [0.3.2](https://github.com/cmglezpdev/openyap/compare/v0.3.1...v0.3.2) (2026-12-05)


### Code Refactoring

* **main:** read environment variables from one typed module ([#67](https://github.com/cmglezpdev/openyap/issues/67)) ([2197dd8](https://github.com/cmglezpdev/openyap/commit/2197dd88b410cda4739fce7d1d5021e7ae19f788))

## [0.3.1](https://github.com/cmglezpdev/openyap/compare/v0.3.0...v0.3.1) (2026-12-05)


### Code Refactoring

* **agents:** replace rule prose with checks and keep only text that earns its place ([#64](https://github.com/cmglezpdev/openyap/issues/64)) ([0686a72](https://github.com/cmglezpdev/openyap/commit/0686a728118a6cd052f21bad5df3aa59311eb144))
* **renderer:** move 13 effects into handlers and render ([#61](https://github.com/cmglezpdev/openyap/issues/61)) ([4f9cac5](https://github.com/cmglezpdev/openyap/commit/4f9cac5ef8b41bd659cff0d88f8a435b29b4d366))
* **renderer:** move 4 effects to CSS and keep the chart tooltip on its bar ([#63](https://github.com/cmglezpdev/openyap/issues/63)) ([f4cc12a](https://github.com/cmglezpdev/openyap/commit/f4cc12a3227672df919dd9ba2e410b22913a9069))


### Miscellaneous Chores

* **release:** list refactors in the changelog and release 0.3.1 ([#65](https://github.com/cmglezpdev/openyap/issues/65)) ([fb70462](https://github.com/cmglezpdev/openyap/commit/fb704621148d262b8133a8309bc1a4308a397e15))

## [0.3.0](https://github.com/cmglezpdev/openyap/compare/v0.2.1...v0.3.0) (2026-12-04)


### Features

* **tray:** group the menu with separators ([#58](https://github.com/cmglezpdev/openyap/issues/58)) ([093c9ea](https://github.com/cmglezpdev/openyap/commit/093c9eaa29653da7ef56cc4a8807da8741f1f4c4))

## [0.2.1](https://github.com/cmglezpdev/openyap/compare/v0.2.0...v0.2.1) (2026-12-04)


### Bug Fixes

* **settings:** keep valid settings when another version opens the file ([#47](https://github.com/cmglezpdev/openyap/issues/47)) ([4f8b416](https://github.com/cmglezpdev/openyap/commit/4f8b416dc141268a5e67951043b9ec060e2598fa))

## [0.2.0](https://github.com/cmglezpdev/openyap/compare/v0.1.0...v0.2.0) (2026-12-04)


### Features

* **hotkeys:** add a configurable Cancel shortcut that discards the recording ([#42](https://github.com/cmglezpdev/openyap/issues/42)) ([5d10e90](https://github.com/cmglezpdev/openyap/commit/5d10e90696c395495b2e3c0bd9a4f3df734957fb))
* **settings:** add an Open at login switch ([#43](https://github.com/cmglezpdev/openyap/issues/43)) ([fdd1e8d](https://github.com/cmglezpdev/openyap/commit/fdd1e8dfcd416af6db7bdd169cb3eb7853428d6f))

## 0.1.0 (2026-12-03)


### Features

* **analytics:** record provider usage in createPipeline and add the analytics page ([#27](https://github.com/cmglezpdev/openyap/issues/27)) ([75b3fba](https://github.com/cmglezpdev/openyap/commit/75b3fba322fe413c209a626e559fd2e9740cb6f4))
* **app:** first-run onboarding and open the dashboard at launch ([#37](https://github.com/cmglezpdev/openyap/issues/37)) ([08cb68d](https://github.com/cmglezpdev/openyap/commit/08cb68d5e49996f48948eaf5e1f8c6ddecab1ef0))
* **app:** rebuild Analytics, Dictionary, models, API keys and Settings ([#33](https://github.com/cmglezpdev/openyap/issues/33)) ([cd79481](https://github.com/cmglezpdev/openyap/commit/cd7948109dde9b0559cc52a6cdf2fdb1b0dff347))
* **delivery:** paste dictated text at the cursor with createDeliverer and the macOS helper ([#10](https://github.com/cmglezpdev/openyap/issues/10)) ([e6d91a7](https://github.com/cmglezpdev/openyap/commit/e6d91a7ca9a88b37b773403a6b43dcecf7c924e8))
* **dictation:** add createDictation, the session core with ordered delivery ([#2](https://github.com/cmglezpdev/openyap/issues/2)) ([e4b6529](https://github.com/cmglezpdev/openyap/commit/e4b652937cdb4af9869bf61bc5c4a1c7e685fd6a))
* **history:** add the tray, main window pages, and history with createHistoryActions retry ([#21](https://github.com/cmglezpdev/openyap/issues/21)) ([74676cc](https://github.com/cmglezpdev/openyap/commit/74676cc73e460f9e541643f0660c22c26308dcbb))
* **hotkeys:** toggle and hold dictation from a helper event tap ([#11](https://github.com/cmglezpdev/openyap/issues/11)) ([9461e06](https://github.com/cmglezpdev/openyap/commit/9461e067ab089279834b85d4abdc14449926a519))
* **icon:** add the app icon and show it in the Dock ([#16](https://github.com/cmglezpdev/openyap/issues/16)) ([9049e55](https://github.com/cmglezpdev/openyap/commit/9049e5538d6977d8e58c490d57b119409809466c))
* **media:** pause and resume system media around recordings with createMediaControl ([#20](https://github.com/cmglezpdev/openyap/issues/20)) ([f275e67](https://github.com/cmglezpdev/openyap/commit/f275e6739a136dd6781e4ed93d365c3b1ebfd870))
* **pill:** add the pill window with createRecorder and live audio capture ([#3](https://github.com/cmglezpdev/openyap/issues/3)) ([33e586c](https://github.com/cmglezpdev/openyap/commit/33e586c54a9afb655cc0ed4e67fc315b86156d35))
* **pill:** black and gray design with spring pill motion and calm page transitions ([#28](https://github.com/cmglezpdev/openyap/issues/28)) ([6cd4ddd](https://github.com/cmglezpdev/openyap/commit/6cd4ddd07143622df7c75564e67bd59a07795598))
* **pill:** hide the pill when idle and add Left, Center, Right positions ([#34](https://github.com/cmglezpdev/openyap/issues/34)) ([08e6323](https://github.com/cmglezpdev/openyap/commit/08e6323466fb88157ebabd281a1f9342c6156be0))
* **providers:** transcribe and clean recordings with createPipeline ([#4](https://github.com/cmglezpdev/openyap/issues/4)) ([d14c793](https://github.com/cmglezpdev/openyap/commit/d14c79387bbc61e2f7d003d2126299ed26051acb))
* **release:** ship signed macOS releases with in-app updates ([#38](https://github.com/cmglezpdev/openyap/issues/38)) ([4f5e08b](https://github.com/cmglezpdev/openyap/commit/4f5e08b5306eacc68e3f740c37507e1ca1ba2fdd))
* **scaffold:** create the electron-vite app skeleton ([#1](https://github.com/cmglezpdev/openyap/issues/1)) ([1b038ff](https://github.com/cmglezpdev/openyap/commit/1b038ff458121fa0ee6d40a30f7eda9943344169))
* **settings:** add initial settings configuration for enabled plugins ([d4aba25](https://github.com/cmglezpdev/openyap/commit/d4aba25a698400ae3afe2bcb7ef3b8d171373c5a))
* **sounds:** add the Chime recording sound from OpenWhispr ([#23](https://github.com/cmglezpdev/openyap/issues/23)) ([a9a3bca](https://github.com/cmglezpdev/openyap/commit/a9a3bca869cd430a6c921fb01b7eb27cd3631307))
* **sounds:** play a sound when recording starts and stops ([#19](https://github.com/cmglezpdev/openyap/issues/19)) ([ef29b3e](https://github.com/cmglezpdev/openyap/commit/ef29b3e904ba89684c74cc4e4838a6c6071c39ed))
* **ui:** redesign the pill, the window shell, and HistoryPage ([#30](https://github.com/cmglezpdev/openyap/issues/30)) ([271d402](https://github.com/cmglezpdev/openyap/commit/271d402571d2d083edb8f9fcf6ebc2f3493cfe31))
* **windows:** start with only the pill and keep OpenYap out of the Dock ([#35](https://github.com/cmglezpdev/openyap/issues/35)) ([e73c730](https://github.com/cmglezpdev/openyap/commit/e73c7302578804aef395f80c3ffa1455194db3cb))


### Bug Fixes

* **main:** use async safeStorage and one pill closed listener ([#36](https://github.com/cmglezpdev/openyap/issues/36)) ([2172a14](https://github.com/cmglezpdev/openyap/commit/2172a140dedd2e7b047375a2999af1c316e98447))
* **pill:** size the notice popup to its message ([#12](https://github.com/cmglezpdev/openyap/issues/12)) ([cacba6f](https://github.com/cmglezpdev/openyap/commit/cacba6f79a1856489c479bef523848ba32ebb365))
