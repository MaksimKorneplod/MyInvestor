package service

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

var CourseID = regexp.MustCompile(`^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`)

type Course struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Published bool   `json:"published"`
	Version   int64  `json:"version"`
	CourseContent
}

type CourseContent struct {
	Description string         `json:"description"`
	Cover       string         `json:"cover"`
	Lessons     []CourseLesson `json:"lessons"`
}

type CourseLesson struct {
	Title  string        `json:"title"`
	Blocks []CourseBlock `json:"blocks"`
}

type CourseBlock struct {
	Text  string `json:"text"`
	Image string `json:"image"`
	Alt   string `json:"alt"`
}

func (c *Course) Validate() bool {
	c.Title = strings.TrimSpace(c.Title)
	if c.Lessons == nil {
		c.Lessons = []CourseLesson{}
	}
	if c.Title == "" || utf8.RuneCountInString(c.Title) > 160 || utf8.RuneCountInString(c.Description) > 2000 ||
		len(c.Lessons) > 100 || (c.Published && len(c.Lessons) == 0) || (c.Cover != "" && !CourseID.MatchString(c.Cover)) {
		return false
	}
	for i := range c.Lessons {
		lesson := &c.Lessons[i]
		lesson.Title = strings.TrimSpace(lesson.Title)
		if lesson.Blocks == nil {
			lesson.Blocks = []CourseBlock{}
		}
		if lesson.Title == "" || utf8.RuneCountInString(lesson.Title) > 160 || len(lesson.Blocks) > 100 || (c.Published && len(lesson.Blocks) == 0) {
			return false
		}
		for _, block := range lesson.Blocks {
			if utf8.RuneCountInString(block.Text) > 20000 || utf8.RuneCountInString(block.Alt) > 300 ||
				(block.Image != "" && !CourseID.MatchString(block.Image)) ||
				(block.Image == "" && c.Published && strings.TrimSpace(block.Text) == "") {
				return false
			}
		}
	}
	return true
}

func (c CourseContent) ImageIDs() []string {
	ids := make([]string, 0)
	if c.Cover != "" {
		ids = append(ids, c.Cover)
	}
	for _, l := range c.Lessons {
		for _, b := range l.Blocks {
			if b.Image != "" {
				ids = append(ids, b.Image)
			}
		}
	}
	return ids
}
