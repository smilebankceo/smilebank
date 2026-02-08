"""
메뉴얼 파일 읽기 도구
DOCX, HWP, PDF, XLSX 파일에서 텍스트를 추출합니다.
"""
import os
import sys
from pathlib import Path

# 프로젝트 루트를 경로에 추가
sys.path.insert(0, str(Path(__file__).parent.parent))

def read_docx(file_path):
    """DOCX 파일 읽기"""
    try:
        from docx import Document
        doc = Document(file_path)
        text = []
        for paragraph in doc.paragraphs:
            if paragraph.text.strip():
                text.append(paragraph.text)
        return "\n".join(text)
    except ImportError:
        return f"[오류] python-docx 라이브러리가 필요합니다. pip install python-docx"
    except Exception as e:
        return f"[오류] DOCX 파일 읽기 실패: {str(e)}"

def read_hwp(file_path):
    """HWP 파일 읽기 (제한적 지원)"""
    try:
        import olefile
        import struct
        
        if not olefile.isOleFile(file_path):
            return "[오류] HWP 파일 형식이 아닙니다."
        
        ole = olefile.OleFileIO(file_path)
        if ole.exists('PrvText'):
            stream = ole.openstream('PrvText')
            data = stream.read()
            # HWP 파일 파싱은 복잡하므로 기본적인 텍스트만 추출 시도
            try:
                text = data.decode('utf-16le', errors='ignore')
                return text
            except:
                return "[오류] HWP 파일 텍스트 추출 실패"
        else:
            return "[오류] HWP 파일에서 텍스트 스트림을 찾을 수 없습니다."
    except ImportError:
        return f"[오류] olefile 라이브러리가 필요합니다. pip install olefile"
    except Exception as e:
        return f"[오류] HWP 파일 읽기 실패: {str(e)}"

def read_pdf(file_path):
    """PDF 파일 읽기"""
    try:
        # pdfplumber 우선 시도 (더 나은 텍스트 추출)
        try:
            import pdfplumber
            text_parts = []
            with pdfplumber.open(file_path) as pdf:
                for i, page in enumerate(pdf.pages, 1):
                    page_text = page.extract_text()
                    if page_text:
                        text_parts.append(f"\n=== 페이지 {i} ===\n")
                        text_parts.append(page_text)
            return "\n".join(text_parts) if text_parts else "[오류] PDF에서 텍스트를 추출할 수 없습니다."
        except ImportError:
            # pdfplumber가 없으면 PyPDF2 시도
            import PyPDF2
            text_parts = []
            with open(file_path, 'rb') as file:
                pdf_reader = PyPDF2.PdfReader(file)
                for i, page in enumerate(pdf_reader.pages, 1):
                    page_text = page.extract_text()
                    if page_text:
                        text_parts.append(f"\n=== 페이지 {i} ===\n")
                        text_parts.append(page_text)
            return "\n".join(text_parts) if text_parts else "[오류] PDF에서 텍스트를 추출할 수 없습니다."
    except ImportError:
        return f"[오류] PDF 라이브러리가 필요합니다. pip install pdfplumber 또는 pip install PyPDF2"
    except Exception as e:
        return f"[오류] PDF 파일 읽기 실패: {str(e)}"

def read_xlsx(file_path):
    """XLSX 파일 읽기"""
    try:
        import openpyxl
        wb = openpyxl.load_workbook(file_path, data_only=True)
        text_parts = []
        
        for sheet_name in wb.sheetnames:
            sheet = wb[sheet_name]
            text_parts.append(f"\n=== 시트: {sheet_name} ===\n")
            
            for row in sheet.iter_rows(values_only=True):
                row_text = "\t".join([str(cell) if cell is not None else "" for cell in row])
                if row_text.strip():
                    text_parts.append(row_text)
        
        return "\n".join(text_parts)
    except ImportError:
        return f"[오류] openpyxl 라이브러리가 필요합니다. pip install openpyxl"
    except Exception as e:
        return f"[오류] XLSX 파일 읽기 실패: {str(e)}"

def read_file(file_path):
    """파일 형식에 따라 적절한 함수 호출"""
    file_path = Path(file_path)
    
    if not file_path.exists():
        return f"[오류] 파일을 찾을 수 없습니다: {file_path}"
    
    ext = file_path.suffix.lower()
    
    if ext == '.docx':
        return read_docx(file_path)
    elif ext == '.hwp':
        return read_hwp(file_path)
    elif ext == '.pdf':
        return read_pdf(file_path)
    elif ext in ['.xlsx', '.xls']:
        return read_xlsx(file_path)
    else:
        return f"[오류] 지원하지 않는 파일 형식: {ext}"

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("사용법: python read_manuals.py <파일경로>")
        sys.exit(1)
    
    file_path = sys.argv[1]
    content = read_file(file_path)
    
    # UTF-8로 인코딩하여 출력
    try:
        sys.stdout.buffer.write(content.encode('utf-8'))
    except:
        print(content)

