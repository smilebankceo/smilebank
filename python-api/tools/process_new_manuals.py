"""
새로운 메뉴얼 파일만 학습하는 도구
이미 학습한 파일은 기억하고, 새로운 파일만 처리합니다.
"""
import os
import json
import sys
from pathlib import Path
from datetime import datetime
from read_manuals import read_file

# 프로젝트 루트를 경로에 추가
sys.path.insert(0, str(Path(__file__).parent.parent))

# 학습된 파일 목록 저장 경로
PROCESSED_FILES_JSON = Path(__file__).parent / "processed_files.json"

def load_processed_files():
    """학습된 파일 목록 로드"""
    if PROCESSED_FILES_JSON.exists():
        try:
            with open(PROCESSED_FILES_JSON, 'r', encoding='utf-8') as f:
                return json.load(f)
        except:
            return {}
    return {}

def save_processed_files(processed_files):
    """학습된 파일 목록 저장"""
    with open(PROCESSED_FILES_JSON, 'w', encoding='utf-8') as f:
        json.dump(processed_files, f, ensure_ascii=False, indent=2)

def get_file_info(file_path):
    """파일의 경로와 수정 시간 정보 반환"""
    file_path = Path(file_path)
    if file_path.exists():
        stat = file_path.stat()
        return {
            'path': str(file_path.resolve()),
            'modified_time': stat.st_mtime,
            'size': stat.st_size
        }
    return None

def is_file_new(file_path, processed_files):
    """파일이 새로운 파일인지 확인"""
    file_info = get_file_info(file_path)
    if not file_info:
        return False
    
    file_path_str = file_info['path']
    
    # 파일이 목록에 없으면 새로운 파일
    if file_path_str not in processed_files:
        return True
    
    # 파일이 목록에 있지만 수정 시간이 다르면 새로운 파일 (업데이트됨)
    stored_info = processed_files[file_path_str]
    if stored_info.get('modified_time') != file_info['modified_time']:
        return True
    
    return False

def find_manual_files(manuals_dir):
    """manuals 디렉토리에서 지원하는 파일 형식 찾기"""
    manuals_dir = Path(manuals_dir)
    if not manuals_dir.exists():
        return []
    
    supported_extensions = ['.pdf', '.docx', '.hwp', '.xlsx', '.xls']
    files = []
    
    for ext in supported_extensions:
        files.extend(manuals_dir.rglob(f'*{ext}'))
    
    return files

def process_new_files(manuals_dir):
    """새로운 파일만 찾아서 처리"""
    manuals_dir = Path(manuals_dir)
    processed_files = load_processed_files()
    new_files = []
    
    # 모든 파일 찾기
    all_files = find_manual_files(manuals_dir)
    
    # 새로운 파일만 필터링
    for file_path in all_files:
        if is_file_new(file_path, processed_files):
            new_files.append(file_path)
    
    return new_files, processed_files

def mark_as_processed(file_path, processed_files):
    """파일을 처리 완료로 표시"""
    file_info = get_file_info(file_path)
    if file_info:
        processed_files[file_info['path']] = {
            'modified_time': file_info['modified_time'],
            'size': file_info['size'],
            'processed_at': datetime.now().isoformat()
        }

if __name__ == "__main__":
    manuals_dir = Path(__file__).parent.parent / "manuals"
    
    if len(sys.argv) > 1:
        manuals_dir = Path(sys.argv[1])
    
    print(f"메뉴얼 디렉토리 스캔: {manuals_dir}")
    
    # 새로운 파일 찾기
    new_files, processed_files = process_new_files(manuals_dir)
    
    if not new_files:
        print("\n새로운 파일이 없습니다. 모든 파일이 이미 학습되었습니다.")
        sys.exit(0)
    
    print(f"\n새로운 파일 {len(new_files)}개 발견:")
    for i, file_path in enumerate(new_files, 1):
        print(f"  {i}. {file_path.relative_to(manuals_dir)}")
    
    print("\n새로운 파일 내용 읽기 시작...\n")
    print("=" * 80)
    
    # 새로운 파일 처리
    for file_path in new_files:
        print(f"\n[처리 중] {file_path.name}")
        print("-" * 80)
        
        try:
            content = read_file(file_path)
            if content and not content.startswith("[오류]"):
                # 파일 내용 출력
                print(content)
                # 처리 완료로 표시
                mark_as_processed(file_path, processed_files)
                print(f"\n[완료] {file_path.name} 처리 완료")
            else:
                print(f"[스킵] {file_path.name}: {content}")
        except Exception as e:
            print(f"[오류] {file_path.name} 처리 실패: {str(e)}")
        
        print("=" * 80)
    
    # 처리된 파일 목록 저장
    save_processed_files(processed_files)
    
    print(f"\n총 {len(new_files)}개 파일 처리 완료")
    print(f"처리된 파일 목록 저장: {PROCESSED_FILES_JSON}")















