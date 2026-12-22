# MES Dyeburst

Status 2026-12-22:
- **Google Play:** app id 4972281822871702266, closed testing Alpha (mes-android-testers group, 178 countries), release 1.0 (code 1), sent for review 2026-12-22. Join link https://play.google.com/apps/testing/fm.mes.dyeburst . Signing key ~/keystores/dyeburst-release.jks (alias dyeburst), passwords in android/keystore.properties (+ ~/keystores/dyeburst-keystore.properties.bak), never committed.
- **App Store: not submitted.** The bundle id fm.mes.dyeburst is registered, but App Store Connect and Xcode's account were both signed out, so there is no app record and no upload yet (steps at the end).

App name (both stores): MES Dyeburst
Subtitle (App Store, max 30): Bubble pop with paint power
Category: Games > Puzzle (second: Casual). Price: free. No ads, no in-app purchases, no tracking. Not a "kids" listing (mixed audience).
Bundle id / package: fm.mes.dyeburst. Version 1.0 (1).

## Short description (Play, max 80)

Pop bubbles, earn coins, repaint the board. 60 levels, offline, no ads.

## Full description

MES Dyeburst is a bubble puzzle game with a twist: every bubble you burst pays a coin, and coins buy dye.

Got the wrong colour? Change it. Dye the bubble you are about to shoot, paint one bubble on the board, or tip a bucket of colour over a whole group and make your own match.

• 60 levels, each one checked: it can be won without spending a single coin
• Frozen bubbles, stones, coin purses and a ceiling that comes down
• Daily board: the same 50 shots for everyone in the world, new every day
• Endless mode, and a relaxed mode with no limits
• Rainbow, bomb, fireball, long aim line, undo and hints, all bought with coins you earn
• "Show me" plays a solution when you are stuck
• A shape on every colour, so colours are easy to tell apart
• Portrait or landscape, sound and movement you can switch off

Plays offline. No ads, no account, no tracking. Coins are only earned by playing: there is nothing to buy and there are no loot boxes.

Optional: save a daily or endless score to the Hive leaderboard from your own Hive account.

Made by Math Easy Solutions (mes.fm).

## Keywords (App Store, max 100)

bubble,pop,shooter,puzzle,match 3,color,paint,offline,no ads,casual,levels,daily,relax,coins,arcade

## What's new

First version.

## URLs

Support: https://mes.fm/contact  Marketing: https://mes.fm/dyeburst  Privacy: https://mes.fm/privacy-policy#dyeburst-app

## App Review notes

The whole game plays offline; no account is needed. Coins are an in-game reward only: they cannot be bought, sold or cashed out, and there are no in-app purchases. "Save to Hive leaderboard" (after a daily or endless game) is optional, uses the player's own Hive account and talks to https://mes.fm/api/dyeburst. No ads, no analytics. Only if a player saves a score: their Hive username and that game are sent to mes.fm for the leaderboard.

## Questionnaires

Age rating: no violence, no gambling or simulated gambling, no user-generated content, no web browsing inside the app (links open in the browser). Data safety as answered on Play: User IDs (Hive username) and Other actions (the saved game), collected, not shared, optional, app functionality only. Give the App Store privacy label the same answers (User ID + Gameplay Content, app functionality, linked to the user, no tracking). Target age 13+.

## Pictures

ios/: icon-1024.png, iphone-1..5.png (1320 x 2868, iPhone 6.9"). android/: icon-512.png, feature-1024x500.png, phone-1..5.png.

## App Store steps left

1. The owner signs in to App Store Connect in Brave and in Xcode (Settings > Accounts).
2. New app: name MES Dyeburst, bundle id fm.mes.dyeburst, SKU mes-dyeburst. Put its id into IOS_ID in build-www.py, then `python3.14 build-www.py && npx cap sync`.
3. `cd ios/App && xcodegen generate`, `xcodebuild archive` (this part already works), then `xcodebuild -exportArchive ... -allowProvisioningUpdates` and upload.
4. Texts, 5 pictures and the icon from here; free; all countries except China mainland; automatic release; submit.

## After approval

Store links as for the other apps (mobile-apps.html, android-testers.js, APP_STORE / APP_ANDROID in build_tool_apps.py, installs list) and a "dyeburst" key in mes.fm/apps/latest.json.
