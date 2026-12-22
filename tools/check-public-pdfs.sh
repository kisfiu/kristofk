#!/bin/sh
# Fails if anything public looks like it holds a phone number. Owner rule: no phone number anywhere public.
# A hand-uploaded CV once skipped tools/make-public-cv.py. Two patterns, both counting 9 or more digits:
# - PDFs and page text: any run of digits and separators ( + ( ) space / . - ). Years like "2015 - 2020" (8 digits) pass.
#   PDF text is also checked with its lines joined, so a number that pdftotext splits over two lines is still caught.
# - Code (src/**/*.ts|astro, our own public/**/*.html|js): only runs that start like a phone number
#   (+36, (+36), 06, 00), because SVG paths and colours are digit runs too.
# Default: every tracked PDF, page, script and component. PDFs need pdftotext (poppler-utils).
set -eu
cd "$(dirname "$0")/.."
# one name per line, as it is: names with a space or an accent (Kristóf CV.pdf) must be checked too
set -f
IFS='
'
[ "$#" -gt 0 ] || set -- $(git -c core.quotePath=false ls-files -- ':(icase)*.pdf' 'src/*.md' 'src/*.ts' 'src/*.astro' 'public/*.html' 'public/*.js' ':!public/catgpt/vendor')
ANY='[+(0-9][0-9 ()/.+-]{7,}[0-9]'
PHONE='(\+|\(\+|\b0[06])[0-9 ()/.+-]{7,}[0-9]'
count() { grep -oE "$1" | tr -cd '0-9\n' | awk 'length >= 9' | wc -l; }
status=0
for f in "$@"; do
  if [ ! -e "$f" ]; then
    echo "::error::$f could not be checked: file not found"
    status=1
    continue
  fi
  case "$f" in
    *.[pP][dD][fF])
      text=$(pdftotext "$f" -)
      hits=$(($(printf '%s\n' "$text" | count "$ANY") + $(printf '%s\n' "$text" | tr '\n' ' ' | count "$PHONE"))) ;;
    *.md) hits=$(count "$ANY" < "$f") ;;
    *) hits=$(count "$PHONE" < "$f") ;;
  esac
  if [ "$hits" -gt 0 ]; then
    echo "::error file=$f::$f contains $hits phone-number-like run(s) of 9+ digits"
    status=1
  fi
done
[ "$status" -eq 0 ] && echo "No phone numbers in public PDFs, page text or code."
exit "$status"
