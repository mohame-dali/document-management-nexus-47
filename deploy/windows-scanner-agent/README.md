# DMS Local Windows USB Scanner Bridge (`http://127.0.0.1:17284`)

أداة ربط محلية خفيفة بدون تبعيات خارجية لربط الماسحات الضوئية المتصلة عبر USB مباشرة بجهاز المستخدم العامل بنظام Windows 10/11 مع نظام إدارة الوثائق (DMS)، بالتوازي مع الماسحات الشبكية الخاصة بالخادم.

Pont local léger et sans dépendances externes pour utiliser un scanner USB connecté directement au poste Windows (10/11) depuis le navigateur (Microsoft Edge / Google Chrome), en parallèle des scanners réseau du serveur Linux.

---

## Prérequis / المتطلبات

1. **Windows 10 ou Windows 11** (avec PowerShell 5.1 intégré).
2. **Pilote WIA standard du scanner installé** (la plupart des scanners Canon, HP, Epson, Brother, Fujitsu/Ricoh installent automatiquement un pilote compatible WIA).
3. Service Windows **Acquisition d'image Windows (WIA)** (`stisvc`) démarré.

---

## Installation en 1 clic / التثبيت بنقرة واحدة

1. Extrayez l'archive `dms-windows-scanner-agent.zip` dans un dossier temporaire (ou sur le Bureau).
2. Double-cliquez sur **`install-scanner-agent.bat`**.
3. L'installateur va :
   - Copier les scripts dans `%LOCALAPPDATA%\DMS-Local-Scanner\`
   - Configurer le lancement automatique en arrière-plan à l'ouverture de session Windows (`Startup\DMS-Local-Scanner.lnk`)
   - Démarrer immédiatement le pont HTTP sur **`http://127.0.0.1:17284`**
   - Vérifier les scanners WIA détectés.

---

## Vérification / التحقق من التشغيل

Ouvrez dans Microsoft Edge ou Chrome :
- `http://127.0.0.1:17284/devices`

Vous devriez voir une réponse JSON listant vos scanners USB connectés (`"source": "usb-local"`).

Dans l'interface DMS (onglet **Numérisation / المسح الضوئي** ou page `/dashboard/scan`), cliquez sur **Actualiser l'état / تحديث الحالة** : votre scanner apparaîtra avec le badge **`USB محلي` / `USB local`**.

---

## Autorisation Réseau Privé (Edge / Chrome)

Le pont inclut automatiquement les en-têtes CORS et Private Network Access (`Access-Control-Allow-Private-Network: true`).  
Si Microsoft Edge ou Chrome affiche une demande d'autorisation pour accéder aux appareils sur le réseau local (`127.0.0.1`), cliquez sur **Autoriser / سماح**.

---

## Dépannage / استكشاف الأخطاء

- **Aucun scanner détecté (`count: 0`)** :
  - Vérifiez le câble USB et l'alimentation du scanner.
  - Vérifiez dans `services.msc` que **Acquisition d'image Windows (WIA)** (`stisvc`) est en cours d'exécution.
  - Testez le scanner avec l'application intégrée **Télécopie et numérisation Windows** (`wiaacmgr.exe`) pour confirmer que le pilote WIA est installé.
- **Lancement manuel silencieux** :
  - Exécutez `start-scanner-agent.vbs`.
- **Désinstallation** :
  - Arrêtez le processus `powershell.exe` exécutant `dms-local-scanner.ps1` dans le Gestionnaire des tâches, puis supprimez `%LOCALAPPDATA%\DMS-Local-Scanner` et le raccourci dans `shell:startup`.
