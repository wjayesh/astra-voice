"""Build a separate local Codex Astra target. Never write into the vendor app."""
import os,sys,subprocess as sp,plistlib,tempfile,json,shutil
from pathlib import Path
os.chdir(Path(__file__).resolve().parent.parent)
source=Path('/Applications/ChatGPT.app')
studio=sys.argv[1:]==['studio']
if studio and not Path('desktop/studio').is_dir():
    raise SystemExit('Recording tools are local only. Run python3 desktop/build.py for the live app.')
if not studio and sys.argv[1:]: raise SystemExit('Usage: python3 desktop/build.py')
name='Codex Astra Studio' if studio else 'Codex Astra'
identifier='dev.wjayesh.codex-astra'+('.studio' if studio else '')
root=Path.home()/'.agent-scratch/astra-voice/mac'
root.mkdir(parents=True,exist_ok=True)
def run(*args,**options):
    return sp.run([str(p) for p in args],check=True,**options)
src=source/'Contents'
data=plistlib.loads((src/'Info.plist').read_bytes())
if data['CFBundleIdentifier']!='com.openai.codex' or data['CFBundleVersion']!='38863':
    raise SystemExit('The installed Codex has changed. Check the two Voice layouts against its current source before building.')
run('codesign','--verify','--strict',source)
stage=Path(tempfile.mkdtemp(dir=root,prefix='native-'))
app=stage/(name+'.app'); out=app/'Contents'
try:
    out.mkdir(parents=True)
    for part in ('Frameworks','Resources','MacOS'):
        run('cp','-cR',src/part,out/part)
    for key in ('ASWebAuthenticationSessionWebBrowserSupportCapabilities','CFBundleDocumentTypes','CFBundleURLTypes',
                'NSDockTilePlugIn','CFBundleAlternateNames','NSUserActivityTypes','UTExportedTypeDeclarations',
                'UTImportedTypeDeclarations','LSFileQuarantineEnabled','CFBundleSignature'):
        data.pop(key,None)
    data.update(CFBundleIdentifier=identifier,CFBundleName=name,CFBundleDisplayName=name,CrProductDirName=identifier,
        SUEnableAutomaticChecks=False,SUAutomaticallyUpdate=False,
        NSMicrophoneUsageDescription='Talk to Astra in Codex. OpenAI receives your audio and ElevenLabs speaks the reply text.')
    (out/'Resources/owl-app.ini').write_text('[Owl]\nUserDataDirectoryName='+name+'\nAppVersion='+data['CFBundleShortVersionString']+'\n')
    run('node','desktop/package.mjs',src/'Resources',out/'Resources','studio' if studio else 'personal')
    integrity=out/'integrity.json'
    data['ElectronAsarIntegrity']=json.loads(integrity.read_text())
    run('node','desktop/integrity.mjs',app)
    integrity.unlink()
    (out/'Info.plist').write_bytes(plistlib.dumps(data))
    # Local development signatures only. No access to the original app's
    # private entitlements, permissions, profile, or Keychain identity.
    framework=out/'Frameworks/Codex Framework.framework'
    version=framework/'Versions/Current'
    for item in [*(version/'Libraries').glob('*.dylib'),*(version/'Helpers').glob('*.app'),framework,app]:
        run('codesign','--force','--sign','-',item,stderr=sp.PIPE)
    run('codesign','--verify','--deep','--strict',app)
    print(app)
except BaseException:
    shutil.rmtree(stage)
    raise
