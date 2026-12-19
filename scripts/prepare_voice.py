"""Build a bilingual audio library from the local, attributed guide entries."""
import concurrent.futures
import hashlib
import json
import os
import pathlib
import subprocess
import tempfile
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'web' / 'voice'

def duration(path):
    return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(path)]))

def build(entry):
    lang, card = entry
    text = card['answer_' + lang].strip()
    filename = card['id'] + '-' + lang + '-' + hashlib.sha256(text.encode()).hexdigest()[:12] + '.mp3'
    path = OUT / filename
    if not path.exists():
        payload = json.dumps(dict(text=text, voice_id='stella', format='wav', filter_markdown=True)).encode()
        key = os.getenv('DEEPSEEK_TTS_API_KEY') or os.environ['DEEPSEEK_API_KEY']
        req = urllib.request.Request('https://api.deepseek.com/v1/tools/tts', data=payload, headers={'Authorization':'Bearer ' + key, 'Content-Type':'application/json'})
        with urllib.request.urlopen(req, timeout=90) as response:
            wav = response.read()
        if wav[:4] != b'RIFF' or wav[8:12] != b'WAVE':
            raise ValueError('Invalid guide audio: ' + filename)
        with tempfile.TemporaryDirectory(dir=OUT) as temp:
            dst = pathlib.Path(temp) / filename
            subprocess.run(['ffmpeg','-v','error','-i','pipe:0','-ac','1','-b:a','64k',str(dst)],input=wav,check=True)
            if duration(dst) < 2:
                raise ValueError('Short guide audio: ' + filename)
            dst.replace(path)
    row = dict(id=card['id'], lang=lang, building=card['entity_id'], text=text, citations=card['citations'], file=filename, seconds=round(duration(path),2))
    print(filename, row['seconds'], flush=True)
    return row

if __name__ == '__main__':
    OUT.mkdir(exist_ok=True, parents=True)
    street, hotel = [json.loads((ROOT/'data'/name).read_text())['fact_cards'] for name in ('old_street_corpus.json','bagong_hotel_corpus.json')]
    entries = [(lang,c) for lang in ('zh','en') for c in street if c['id'] != 'os_buildings_list']
    entries += [(lang,c) for c in hotel if c['id'] != 'bg_saig_event' for lang in ('en','zh')]
    rows = []
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        for i in range(0,len(entries),3):
            if sum(r['seconds'] for r in rows) >= 1280 and i >= 28:
                break
            for job in [pool.submit(build,e) for e in entries[i:i+3]]:
                try:
                    rows.append(job.result())
                except Exception as exc:
                    print('FAILED',type(exc).__name__,flush=True)
            index = OUT/'index.json'
            temp = OUT/'index.tmp'
            temp.write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
            temp.replace(index)
    print('Total', len(rows), round(sum(r['seconds'] for r in rows),2))

