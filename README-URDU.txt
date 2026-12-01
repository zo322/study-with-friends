STUDY WITH FRIENDS - FULL STACK VERSION
======================================

YEH AB SIRF HTML FILE NAHI HAI. Is version mein Node.js + Express backend aur SQLite database hai.

REQUIREMENTS
------------
1. Windows PC
2. Node.js 20 ya newer (aap ke PC par Node installed hai to version check kar lein)
3. First time npm install ke liye internet connection

START KARNE KA TAREEQA
----------------------
1. ZIP file ko Extract All karein.
2. Extract folder open karein.
3. start.bat par double-click karein.
4. Pehli dafa dependencies install hongi. Is mein kuch waqt lag sakta hai.
5. Terminal window open rehne dein.
6. Chrome mein yeh address open karein:
   http://localhost:3000

ADMIN LOGIN
-----------
Username ya email: zohaib ya zohaib@edu.com
Password: zohaib@00

ADMIN PANEL SE FRIEND ACCOUNT BANANA
------------------------------------
1. Admin login karein.
2. Friends / Add friends par jayein.
3. Friend ka naam, uska Gmail address aur app password enter karein.
4. Username aur password bhi set karein; friend username ya email se sign in kar sakta hai.
5. Create account dabayein.
6. Friend isi computer/browser par ya same network par server address ke zariye login kar sakta hai.
7. Maximum 10 member accounts allowed hain.
8. Friend ko list se hatane ke liye Remove friend dabayein. Account permanently khatam karne ke liye Delete account use karein; yeh sirf admin ko nazar aata hai.

ADMIN DASHBOARD, USERNAMES AUR PRIVATE CHAT
-------------------------------------------
- Admin ke sidebar ya mobile navigation mein Admin dashboard kholein.
- Dashboard par accounts, groups aur direct-message totals, member last-login waqt aur account list nazar aati hai.
- Member account ko Edit karke naam, username, email ya password badlein. Delete account se member ka account permanently delete hota hai.
- Friends page ke Study With Friends members section se kisi account ko message karein; Messages page par private one-to-one chat jari rakhein.
- Private chat sirf sender aur recipient ko dikhai deti hai. Admin dashboard message totals dikhata hai, message ka matn nahi.
- Har member apne Profile page se Social links add kar sakta hai; Settings mein apna username update kar sakta hai.

FRIENDS AUR GROUPS MANAGE KARNA
------------------------------
- Friends page par kisi friend ke Social button se Instagram, Facebook, TikTok, YouTube, X aur LinkedIn links add ya remove karein.
- Discover groups par Social links button se kisi group ke social links manage karein.
- Admin Discover groups se kisi bhi group ko Delete kar sakta hai. Is se group ki chat, notes aur schedule bhi delete ho jate hain.
- Group room ka Leave button ab aapko group se nikalta hai; yeh group ko delete nahi karta.
- Social links public profile links hone chahiye. Passwords add na karein.

DATABASE
--------
Database automatically data/study-with-friends.sqlite mein create hota hai.
Login passwords database mein bcrypt hash ki shakal mein store hote hain.
Session data alag SQLite file data/sessions.sqlite mein save hota hai.
Workspace data database mein save hota hai, sirf browser localStorage mein nahi.

IMPORTANT SECURITY NOTES
------------------------
- Admin credentials is development setup ke default credentials hain. Internet par deploy karne se pehle .env file banayein aur ADMIN_PASSWORD aur SESSION_SECRET ko strong values se change karein.
- Friend accounts app ke andar create hote hain. Yeh Google/Gmail mailbox create nahi karta aur email invite send nahi karta.
- Abhi local development setup localhost par run hota hai. Dusre devices se access ke liye network/firewall configuration aur secure hosting/HTTPS chahiye.
- Public production launch se pehle HTTPS, backups, email verification/password reset, CSRF protection aur deployment hardening add karna zaroori hai.

ADMIN PASSWORD CHANGE
---------------------
Project folder mein .env.example ki copy bana kar uska naam .env rakhein.
ADMIN_EMAIL aur ADMIN_PASSWORD update karein.
SESSION_SECRET ko lambi random string se replace karein.
Note: Admin account pehli dafa database create hone par seed hota hai. Agar database pehle se ban chuka hai to admin password change karne ke liye database ko reset karna ya admin password reset procedure chalana hoga.
