# إعداد JoEra

## أ) تشغيل التطبيق على الكمبيوتر

1. افتح PowerShell أو CMD جوه فولدر `D:\claude\JoEra`.
2. شغّل: `node server.js`
3. افتح **Edge** أو **Chrome** على: http://localhost:5173
4. هتلاقي أيقونة **Install** (تثبيت) في شريط العنوان على اليمين. دوس عليها وأكّد.
5. كده التطبيق بقى برنامج مستقل على الديسكتوب بأيقونة وشباك لوحده.

ملحوظة: السيرفر لازم يكون شغال وانت بتفتح التطبيق على اللوكال (بعد التثبيت بيشتغل أوفلاين كمان من الكاش، بس الأفضل تسيبه شغال).

## ب) إعداد Google Cloud لمزامنة Drive

1. ادخل على https://console.cloud.google.com واعمل **Project** جديد (مثلاً JoEra).
2. من **APIs & Services → Library** دور على **Google Drive API** وفعّلها (Enable).
3. من **OAuth consent screen**:
   - User type: **External**.
   - اكتب اسم التطبيق (JoEra) وإيميلك.
   - خلّي الحالة **Testing**.
   - في **Test users** ضيف الـ Gmail بتاعك (والإيميل اللي هتستخدمه على الموبايل لو مختلف).
4. من **Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - **Authorized JavaScript origins** ضيف:
     - `http://localhost:5173`
     - `https://<github-username>.github.io` (غيّر `<github-username>` باسم حسابك على GitHub)
   - دوس Create وانسخ الـ **Client ID** (بيخلص بـ `.apps.googleusercontent.com`).
5. افتح التطبيق → **الإعدادات** → الصق الـ Client ID في الخانة → دوس **"اتصل وزامن"** واختار حسابك.

ملاحظات:
- التطبيق بيستخدم صلاحية Drive الكاملة (`https://www.googleapis.com/auth/drive`)، لأنه بيشتغل على فولدر موجود أصلاً.
- الداتا بتتحفظ في: **My Drive / claude / JoEra / joera-data.json** (الفولدر موجود فعلاً).
- في وضع Testing جوجل هيظهرلك تحذير **"Google hasn't verified this app"**. ده طبيعي لتطبيق شخصي: دوس **Advanced** ثم **Go to JoEra (unsafe)** وكمّل.
- في وضع Testing التوكن ممكن ينتهي بعد فترة، فلو طلب منك تسجيل دخول تاني دوس زرار المزامنة.

## ج) استضافة التطبيق للموبايل (Samsung S24)

1. اعمل repository جديد على GitHub (مثلاً `JoEra`).
2. ارفع محتوى الفولدر ده عليه:
   ```
   git init
   git add .
   git commit -m "JoEra"
   git branch -M main
   git remote add origin https://github.com/<github-username>/JoEra.git
   git push -u origin main
   ```
3. على GitHub: **Settings → Pages → Build and deployment**: Source = **Deploy from a branch**، Branch = **main** و Folder = **/ (root)** ثم Save.
4. استنى دقيقة وهيطلعلك الرابط: `https://<github-username>.github.io/JoEra/`
5. تأكد إن `https://<github-username>.github.io` مضاف في Authorized JavaScript origins (الخطوة ب-4).
6. افتح الرابط في **Chrome على الموبايل** → القائمة (⋮) → **Add to Home screen / Install app**.

مهم تعرفه:
- الموبايل **مش بيقدر يقرا فولدرات الكورسات** اللي على الكمبيوتر.
- الكورسات اللي بتضيفها على الكمبيوتر بتتزامن للموبايل عن طريق Drive، وتقدر تعلّم الدروس كمكتملة من الموبايل.
- كمان تقدر تضيف كورسات أونلاين من الموبايل (بلصق المنهج/الـ curriculum).
- لازم تحط نفس الـ Client ID في إعدادات التطبيق على الموبايل كمان.

## د) إزاي بتشتغل المزامنة

- التطبيق بيحفظ الداتا محلياً في المتصفح، وبيزامنها مع ملف `joera-data.json` على Drive.
- المزامنة **دمج (merge)** مش استبدال: التقدم من الجهازين بيتجمع ومفيش حاجة بتتمسح.
- بتشتغل **تلقائي** لما تفتح التطبيق ولما تحصل تغييرات (تعليم درس، إضافة كورس...).
- تقدر تعملها يدوي بزرار **☁️** في الشريط.
- حالة المزامنة بتظهر جنب الزرار (متصل / جاري المزامنة / مش متوصل).
