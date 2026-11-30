<?php
declare(strict_types=1);
namespace Elephant;

function contact_attachments(): array {
    if(!$_FILES)return [];
    if(array_keys($_FILES)!==['attachments'])invalid('Nieprawidłowe załączniki.');
    $f=$_FILES['attachments'];
    foreach(['name','tmp_name','error','size'] as $key)if(!is_array($f[$key]??null))invalid('Nieprawidłowe załączniki.');
    if(count($f['name'])>3)invalid('Dodaj maksymalnie 3 pliki, każdy do 2 MB.');
    $dir=config()['private_dir'].'/attachments';if(!is_dir($dir)&&!mkdir($dir,0700,true)&&!is_dir($dir))throw new \RuntimeException('Cannot create attachment storage.');
    $lock=fopen($dir.'/.lock','c');if(!$lock||!flock($lock,LOCK_EX))throw new \RuntimeException('Cannot lock attachment storage.');
    $saved=[];
    try {
        $used=0;foreach(glob($dir.'/*')?:[] as $path)$used+=is_file($path)?filesize($path):0;
        foreach($f['name'] as $i=>$original){
            $error=$f['error'][$i]??null;if($error===UPLOAD_ERR_NO_FILE)continue;
            if($error!==UPLOAD_ERR_OK)invalid('Nie udało się przesłać pliku. Dodaj pliki JPG, PNG lub PDF, każdy do 2 MB.');
            $tmp=$f['tmp_name'][$i]??'';if(!is_string($tmp)||!is_uploaded_file($tmp))invalid('Nieprawidłowy plik.');
            $bytes=filesize($tmp);if(!$bytes||$bytes>2*1024*1024)invalid('Każdy załącznik może mieć maksymalnie 2 MB.');
            $name=basename(str_replace('\\','/',text($original,240,true)));$name=preg_replace('/[\x00-\x1F\x7F]/u','',$name);
            $mime=(new \finfo(FILEINFO_MIME_TYPE))->file($tmp);$extension=strtolower(pathinfo($name,PATHINFO_EXTENSION));
            $types=['image/jpeg'=>['jpg','jpeg'],'image/png'=>['png'],'application/pdf'=>['pdf']];
            if(!isset($types[$mime])||!in_array($extension,$types[$mime],true))invalid('Dodaj wyłącznie zdjęcia JPG/PNG lub rzuty w PDF.');
            $file=id().'.'.$types[$mime][0];$path=$dir.'/'.$file;
            if($mime==='application/pdf'){
                if(file_get_contents($tmp,false,null,0,5)!=='%PDF-')invalid('Nieprawidłowy plik PDF.');
                if(!move_uploaded_file($tmp,$path))throw new \RuntimeException('Cannot save attachment.');
            }else{
                $size=@getimagesize($tmp);if(!$size||$size[0]*$size[1]>16000000)invalid('Zdjęcie może mieć maksymalnie 16 megapikseli.');
                $image=@imagecreatefromstring(file_get_contents($tmp));if(!$image)invalid('Nie można odczytać zdjęcia.');
                try{if($mime==='image/png'){imagealphablending($image,false);imagesavealpha($image,true);$ok=imagepng($image,$path,6);}else{$ok=imagejpeg($image,$path,90);}}finally{imagedestroy($image);}
                if(!$ok){@unlink($path);throw new \RuntimeException('Cannot save attachment.');}
            }
            chmod($path,0600);$saved[]=['id'=>pathinfo($file,PATHINFO_FILENAME),'file'=>$file,'name'=>$name,'mime'=>$mime,'size'=>filesize($path)];
            $used+=filesize($path);if($used>200*1024*1024)invalid('Pracownia nie może teraz przyjąć kolejnych plików. Wyślij zapytanie bez załączników lub skontaktuj się e-mailem.');
        }
        return $saved;
    }catch(\Throwable $e){delete_attachments($saved);throw $e;}
    finally{flock($lock,LOCK_UN);fclose($lock);}
}
function delete_attachments(array $files): void {
    foreach($files as $a)if(preg_match('/^[a-f0-9]{32}\.(?:jpg|png|pdf)$/D',$a['file']??'')){
        $path=config()['private_dir'].'/attachments/'.$a['file'];if(is_file($path)&&!unlink($path))error_log('[Elephant] Cannot remove private attachment.');
    }
}
function serve_attachment(): never {
    method('GET');$wanted=item_id($_GET['id']??'');$found=null;
    foreach(state_row()['state']['inquiries'] as $inquiry)foreach($inquiry['attachments']??[] as $a)if($a['id']===$wanted)$found=$a;
    if(!$found||!preg_match('/^[a-f0-9]{32}\.(?:jpg|png|pdf)$/D',$found['file']))problem('Nie znaleziono załącznika.',404);
    $path=config()['private_dir'].'/attachments/'.$found['file'];if(!is_file($path))problem('Nie znaleziono załącznika.',404);
    session_write_close();header('Content-Type: application/octet-stream');header('X-Content-Type-Options: nosniff');header('Cache-Control: private, no-store');header("Content-Security-Policy: sandbox; default-src 'none'");
    header('Content-Disposition: attachment; filename="zalacznik.'.pathinfo($found['file'],PATHINFO_EXTENSION).'"; filename*=UTF-8\'\''.rawurlencode($found['name']));header('Content-Length: '.filesize($path));readfile($path);exit;
}
